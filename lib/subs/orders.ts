// Abonnements payés avec le portefeuille : réservation, appel fournisseur, débit définitif ou retour des fonds. Expiration et suspension automatiques.
// Un même document porte l'abonnement ; chaque renouvellement a sa propre réservation (`subs_renewals`).
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { holds } from '../comms/money';
import { enc, dec } from '../apikey';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { warn } from '../log';
import { subsConfig, type SubsConfig } from './config';
import { isp, vpn, ProviderError } from './providers';
import { ipOffers, ipPrice, vpnPrice, type IpSel } from './catalog';

export const wallet = holds('subs', 'sb');
export const subRef = (id: string) => db.doc(`subscriptions/${id}`);
const renewRef = (id: string) => db.doc(`subs_renewals/${id}`);
export type Status = 'pending' | 'processing' | 'active' | 'expired' | 'failed' | 'refunded' | 'revoked';
const OPEN: Status[] = ['pending', 'processing'];
export const MAX_ACTIVE = 5;
const DAY = 86_400_000;
export const addMonths = (from: number, n: number) => { const d = new Date(from), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime(); };
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
const password = () => Array.from({ length: 14 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const usd = (u: number) => (u / 1e6).toFixed(2) + ' $';
const when = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const tell = (uid: string, title: string, body: string) => notify(uid, title, body).catch(e => warn('subs.notify_failed', { message: (e as Error).message }));
const askAdmin = (title: string, id: string, extra: string) => alertAdmins(title, ['À vérifier chez le fournisseur, puis à traiter depuis l’administration « VPN et IP ».'], [['Abonnement', id], ['Détail', extra]]);

export type Buy = { requestId: string; maxUnits: number; termsAccepted: boolean } & ({ kind: 'vpn'; months: number } | ({ kind: 'ip'; answers: Record<string, string> } & IpSel));

export async function buy(uid: string, b: Buy) {
  const id = `${uid}_${b.requestId}`, ref = subRef(id);
  const known = (await ref.get()).data(); if (known) return view(id, known);
  if (!b.termsAccepted) throw new HttpError(400, 'subs_terms_required');
  const c = await subsConfig();
  const mine = (await db.collection('subscriptions').where('merchantId', '==', uid).get()).docs.filter(d => d.data().kind === b.kind && ['pending', 'processing', 'active'].includes(d.data().status));
  if (mine.length >= MAX_ACTIVE) throw new HttpError(409, 'subs_limit');
  let data: Record<string, unknown>, q: { costUnits: number; priceUnits: number };
  if (b.kind === 'vpn') {
    q = vpnPrice(c, b.months);
    data = { kind: 'vpn', title: `VPN ${b.months} mois`, months: b.months, username: 'cv' + crypto.randomBytes(6).toString('hex'), passwordEnc: enc(password()) };
  } else {
    const offer = (await ipOffers(c)).find(o => o.id === b.productId), plan = offer?.plans.find(p => p.id === b.planId), loc = offer?.locations.find(l => l.id === b.locationId);
    if (!offer || !plan || !loc) throw new HttpError(409, 'subs_offer_unavailable');
    const answers = Object.fromEntries(offer.questions.map(x => [String(x.id), String(b.answers[String(x.id)] ?? '').trim().slice(0, 200)]));
    if (offer.questions.some(x => x.required && !answers[String(x.id)])) throw new HttpError(400, 'subs_answers_required');
    q = await ipPrice(c, b);
    data = { kind: 'ip', title: `IP fixe · ${loc.name} · ${plan.name}`, productId: b.productId, planId: b.planId, locationId: b.locationId, answers, providerRef: '' };
  }
  if (q.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed', { priceUnits: q.priceUnits });
  Object.assign(data, { costUnits: q.costUnits, priceUnits: q.priceUnits, totalUnits: q.priceUnits, status: 'pending' as Status, expiresAt: 0, error: '' });
  if (!(await wallet.reserve(uid, id, q.priceUnits, ref, data))) return view(id, (await ref.get()).data()!);
  try {
    if (b.kind === 'vpn') { await vpn(c).create(String(data.username), dec(String(data.passwordEnc))); await activate(id, addMonths(Date.now(), b.months)); }
    else await applyIp(id, await isp(c).order({ product_id: b.productId, product_plan_id: b.planId, product_location_id: b.locationId, quantity: 1, auto_extend: false, product_question_answers: data.answers }));
  } catch (e) {
    if (e instanceof ProviderError) { await fail(id); void askAdmin('VPN et IP : commande refusée par le fournisseur (client non débité)', id, `Code HTTP ${e.status}. Vérifiez le solde et les accès du compte fournisseur.`); }
    else { warn('subs.order_unknown', { id }); await ref.set({ alerted: true }, { merge: true }); void askAdmin('VPN et IP : commande sans réponse certaine', id, 'Les fonds du client restent réservés.'); }
  }
  return view(id, (await ref.get()).data()!);
}

async function activate(id: string, expiresAt: number, patch: Record<string, unknown> = {}) {
  if (!(await wallet.finish(id, subRef(id), true, { status: 'active', expiresAt, ...patch }))) return;
  const o = (await subRef(id).get()).data()!;
  await tell(o.merchantId, 'Abonnement activé', `${o.title} est actif jusqu’au ${when(expiresAt)}. Vos accès sont dans « Mes abonnements ».`);   // jamais d'identifiant dans un e-mail
}
async function fail(id: string) {
  if (!(await wallet.finish(id, subRef(id), false, { status: 'failed' }))) return;
  const o = (await subRef(id).get()).data()!;
  await tell(o.merchantId, 'Commande échouée', `${o.title} n’a pas abouti. Le montant réservé est revenu sur votre solde.`);
}
const proxiesOf = (o: any) => ({ ports: o?.proxy_data?.ports ?? {}, proxies: Array.isArray(o?.proxy_data?.proxies) ? o.proxy_data.proxies : [] });
const dateOf = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? t : 0; };
async function applyIp(id: string, r: any) {
  const ref = subRef(id); if (r?.id) await ref.set({ providerRef: String(r.id) }, { merge: true });
  const s = String(r?.status ?? ''), data = proxiesOf(r), until = dateOf(r?.expire_date);
  if (s === 'refunded' || s === 'unpaid') { if (s === 'unpaid') void askAdmin('VPN et IP : commande non payée chez le fournisseur', id, 'Solde fournisseur probablement insuffisant.'); return fail(id); }
  if (s === 'confirmed' && data.proxies.length && until) return activate(id, until, { accessEnc: enc(JSON.stringify(data)) });
  const o = (await ref.get()).data(); if (o && OPEN.includes(o.status)) await ref.set({ status: r?.id ? 'processing' : 'pending' }, { merge: true });
}

const own = async (uid: string, id: string) => { const o = (await subRef(id).get()).data(); if (!o || o.merchantId !== uid) throw new HttpError(404, 'not_found'); return o; };
/** Identifiants, visibles uniquement par l'acheteur et tant que l'abonnement est actif. */
export async function access(uid: string, id: string) {
  const o = await own(uid, id); if (o.status !== 'active') throw new HttpError(409, 'subs_not_renewable');
  if (o.kind === 'vpn') { const c = await subsConfig(); return { kind: 'vpn' as const, username: String(o.username), password: dec(o.passwordEnc), appUrl: c.vpnAppUrl, guide: c.vpnGuide }; }
  return { kind: 'ip' as const, ...(JSON.parse(dec(o.accessEnc)) as { ports: Record<string, number>; proxies: unknown[] }) };
}
export async function newPassword(uid: string, id: string) {
  const o = await own(uid, id); if (o.kind !== 'vpn' || o.status !== 'active') throw new HttpError(409, 'subs_action_failed');
  const p = password();
  try { await vpn(await subsConfig()).update(o.username, 'password', p); } catch { throw new HttpError(502, 'subs_action_failed'); }
  await subRef(id).set({ passwordEnc: enc(p) }, { merge: true });
}

export async function renewalPrice(uid: string, id: string, months?: number) {
  const o = await own(uid, id); if (!['active', 'expired'].includes(o.status)) throw new HttpError(409, 'subs_not_renewable');
  const c = await subsConfig();
  if (o.kind === 'vpn') return { o, c, months: months ?? o.months, ...vpnPrice(c, months ?? o.months) };
  if (o.status !== 'active' || !o.providerRef) throw new HttpError(409, 'subs_not_renewable');   // une IP expirée est rendue au fournisseur
  return { o, c, months: 0, ...(await ipPrice(c, { productId: o.productId, planId: o.planId, locationId: o.locationId }, o.providerRef)) };
}
export async function renew(uid: string, id: string, b: { requestId: string; maxUnits: number; months?: number }) {
  const rid = `${uid}_r${b.requestId}`, ref = renewRef(rid);
  if ((await ref.get()).exists) return view(id, await own(uid, id));
  const q = await renewalPrice(uid, id, b.months);
  if (q.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed', { priceUnits: q.priceUnits });
  if (!(await wallet.reserve(uid, rid, q.priceUnits, ref, { subId: id, months: q.months, costUnits: q.costUnits, status: 'pending' }))) return view(id, await own(uid, id));
  try {
    let until: number; const patch: Record<string, unknown> = {};
    if (q.o.kind === 'vpn') {
      if (q.o.status === 'expired') await vpn(q.c).update(q.o.username, 'unsuspend');
      await vpn(q.c).update(q.o.username, 'renew');
      until = addMonths(Math.max(Date.now(), q.o.expiresAt), q.months);
    } else {
      const r: any = await isp(q.c).extend(q.o.providerRef, q.o.planId); until = dateOf(r?.expire_date);
      if (!(until > q.o.expiresAt)) throw new Error('unconfirmed');
      if (proxiesOf(r).proxies.length) patch.accessEnc = enc(JSON.stringify(proxiesOf(r)));
    }
    if (await wallet.finish(rid, ref, true, { status: 'done' })) {
      await subRef(id).set({ ...patch, status: 'active', expiresAt: until, totalUnits: (q.o.totalUnits ?? 0) + q.priceUnits, reminded: false }, { merge: true });
      await tell(uid, 'Abonnement renouvelé', `${q.o.title} est actif jusqu’au ${when(until)} (${usd(q.priceUnits)}).`);
    }
  } catch (e) {
    if (e instanceof ProviderError) { await wallet.finish(rid, ref, false, { status: 'failed' }); throw new HttpError(502, 'subs_unavailable'); }
    warn('subs.renew_unknown', { id }); await ref.set({ alerted: true }, { merge: true }); void askAdmin('VPN et IP : renouvellement sans réponse certaine', rid, `Abonnement ${id}. Fonds réservés.`);
  }
  return view(id, await own(uid, id));
}

/** Tâche planifiée existante : commandes d'IP en préparation, rappels, expirations (suspension du VPN). */
export async function sweepSubs() {
  const c: SubsConfig = await subsConfig(); let activated = 0, expired = 0;
  for (const d of (await db.collection('subscriptions').where('status', '==', 'processing').limit(50).get()).docs) {
    try { await applyIp(d.id, await isp(c).get(d.data().providerRef)); activated++; } catch (e) { warn('subs.check_failed', { id: d.id }); }
  }
  for (const d of (await db.collection('subscriptions').where('status', '==', 'active').limit(500).get()).docs) {
    const o = d.data(), ref = subRef(d.id);
    if (o.expiresAt <= Date.now()) {
      if (o.kind === 'vpn') try { await vpn(c).update(o.username, 'suspend'); } catch { warn('subs.suspend_failed', { id: d.id }); continue; }   // réessayé au passage suivant
      await ref.set({ status: 'expired' }, { merge: true }); expired++;
      await tell(o.merchantId, 'Abonnement expiré', `${o.title} est arrivé à expiration.`);
    } else if (!o.reminded && o.expiresAt - Date.now() < 3 * DAY) {
      await ref.set({ reminded: true }, { merge: true });
      await tell(o.merchantId, 'Abonnement bientôt expiré', `${o.title} expire le ${when(o.expiresAt)}. Renouvelez-le depuis « Mes abonnements ».`);
    }
  }
  return { activated, expired };
}

/** Actions de l'administrateur. « revoke » ferme un VPN chez le fournisseur ; une IP ne peut pas y être fermée par API : l'accès est seulement masqué. */
export async function adminAction(id: string, action: 'check' | 'confirm' | 'refund' | 'revoke') {
  const ref = id.includes('_r') && (await renewRef(id).get()).exists ? renewRef(id) : subRef(id), o = (await ref.get()).data(); if (!o) throw new HttpError(404, 'not_found');
  const renewal = ref.path.startsWith('subs_renewals/'), c = await subsConfig();
  if (action === 'refund') {
    const done = o.money === 'reserved' ? await wallet.finish(id, ref, false, { status: renewal ? 'failed' : 'refunded' }) : o.money === 'charged' ? await wallet.refund(id, ref) : false;
    if (!done) throw new HttpError(409, 'not_refundable');
    if (!renewal) { if (o.kind === 'vpn' && o.status === 'active') await vpn(c).update(o.username, 'terminate').catch(() => { void askAdmin('VPN remboursé mais non fermé', id, 'Fermez le compte chez le fournisseur.'); }); await ref.set({ status: 'refunded' }, { merge: true }); }
    await tell(o.merchantId, 'Remboursement', 'Un montant a été remboursé sur votre solde.');
  } else if (renewal) {
    if (action !== 'confirm' || o.money !== 'reserved') throw new HttpError(409, 'subs_action_failed');
    const s = (await subRef(o.subId).get()).data()!;
    if (await wallet.finish(id, ref, true, { status: 'done' })) await subRef(o.subId).set({ status: 'active', expiresAt: addMonths(Math.max(Date.now(), s.expiresAt), o.months || 1), totalUnits: (s.totalUnits ?? 0) + o.chargeUnits }, { merge: true });
  } else if (action === 'check') {
    if (o.kind !== 'ip' || !o.providerRef) throw new HttpError(409, 'subs_action_failed');
    await applyIp(id, await isp(c).get(o.providerRef));
  } else if (action === 'confirm') {
    if (o.kind !== 'vpn' || o.money !== 'reserved') throw new HttpError(409, 'subs_action_failed');
    await activate(id, addMonths(Date.now(), o.months));
  } else {
    if (o.status !== 'active') throw new HttpError(409, 'subs_action_failed');
    if (o.kind === 'vpn') try { await vpn(c).update(o.username, 'terminate'); } catch { throw new HttpError(502, 'subs_action_failed'); }
    await ref.set({ status: 'revoked' }, { merge: true });
    await tell(o.merchantId, 'Abonnement révoqué', `${o.title} a été fermé. Contactez le support pour en savoir plus.`);
  }
}

export const view = (id: string, o: FirebaseFirestore.DocumentData) => ({ id, kind: o.kind as 'vpn' | 'ip', title: o.title as string, status: o.status as Status, expiresAt: o.expiresAt as number, months: (o.months ?? 0) as number, priceUnits: o.totalUnits as number, createdAtMs: o.createdAtMs as number });
