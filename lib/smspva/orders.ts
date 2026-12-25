import { notifyQuiet } from '../audit';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpError } from '../auth';
import { audit, notify, merchantLabel } from '../audit';
import { alertAdmins } from '../admin-alert';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { dialCode } from '../numbers/phone';
import { db } from '../firebase-admin';
import { postEntry, readBal, writeBal } from '../ledger';
import { warn } from '../log';
import * as sp from './activation';
import { ActNumber, Voice } from './activation';
import { providerText, smspvaEnabled, SpvError } from './api';
import { availability, countryName, quote } from './catalog';
// Numéros de vérification SMSPVA (Activation V2), payés uniquement avec le solde disponible, comme les numéros 5sim.
//   Écritures en partie double :  réservation  available → smspva_reserved
//                                 code reçu    smspva_reserved → platform:revenue   (le prix n'est un revenu que si le code est livré)
//                                 aucun code   smspva_reserved → available          (annulation, délai dépassé, numéro refusé, échec d'achat : remboursement immédiat)
//   Cycle : reserved → waiting (numéro délivré) → received (code reçu) | failed (remboursé) ;
//           rachat d'un numéro : reserved → preparing (numéro prêt ?) → waiting ; review = achat d'issue incertaine (réponse perdue).
//   Le montant reste réservé tant que le code n'est pas arrivé : jamais de débit à rembourser a posteriori. Le coût SMSPVA n'est pas passé en écriture : `providerPrice` est conservé pour le rapprochement.
//   Achat d'issue incertaine : la documentation ne donne ni horodatage ni référence de la commande, on ne peut donc pas la retrouver sans risque d'attribuer celle d'un autre utilisateur ;
//   le montant reste réservé 20 minutes puis est rendu (une commande orpheline éventuelle chez SMSPVA expire d'elle-même). Pour un RACHAT, la commande est retrouvée par son numéro.
const MIN = 60_000, STUCK_MS = 3 * MIN, LOST_MS = 20 * MIN, PREPARE_MS = 5 * MIN, GRACE_MS = MIN, LOCK_MS = 60_000;
const col = 'smspva_orders';
const oref = (id: string) => db.doc(`${col}/${id}`);
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const cc = (c: string) => (String(c).startsWith('+') ? String(c) : '+' + String(c));
/** Ligne « Utilisateur » (nom · e-mail) d'une commande ou location, pour les alertes à l'exploitant. */
export async function userRows(r: (id: string) => FirebaseFirestore.DocumentReference, id: string): Promise<[string, string][]> {
  try { const uid = (await r(id).get()).data()?.merchantId; return uid ? [['Utilisateur', await merchantLabel(String(uid))]] : []; } catch { return []; }
}
/** Alerte e-mail à l'exploitant, au plus une par heure et par motif (jamais bloquante). Typiquement : compte SMSPVA à recharger. */
export async function alertOnce(key: string, subject: string, paragraphs: string[], rows: [string, string][] = []) {
  try {
    const ref = db.doc(`system/smspva_alert_${key}`); const last = num((await ref.get()).data()?.at); if (Date.now() - last < 60 * MIN) return;
    await ref.set({ at: Date.now() }); await alertAdmins(subject, paragraphs, rows);
  } catch { /* une alerte manquée ne bloque rien */ }
}
/** Solde SMSPVA insuffisant pour ce numéro : on refuse AVANT de réserver l'argent de l'utilisateur (SMSPVA répondrait 407). Lecture impossible = on laisse passer, l'achat tranchera. Mêmes unités (USD) que les prix. */
export async function assertProviderFunds(providerUnits: number) {
  let b: number; try { const raw = String((await sp.getBalance())?.balance ?? '').replace(',', '.').trim(); if (!raw) return; b = Number(raw); } catch { return; }   // réponse sans solde = illisible, pas « zéro »
  if (!Number.isFinite(b) || Math.round(b * 1e6) >= providerUnits) return;
  await alertOnce('balance', 'Compte SMSPVA à recharger', ['Une commande de numéro a été refusée parce que le solde du compte SMSPVA est inférieur au prix du numéro. Les utilisateurs ne sont pas débités.', 'Rechargez le compte SMSPVA pour rétablir le service.'], [['Solde SMSPVA', String(b)], ['Prix du numéro', (providerUnits / 1e6).toFixed(2)]]);
  throw new SpvError('provider_balance', true, 407, 'preflight_balance');
}
const partner = () => process.env.SMSPVA_PARTNER_KEY?.trim() || undefined;

export type NewOrder = { ref: string; service: string; country: string; operator?: string; voice?: Voice };
export const publicError = (c: string): [number, string] => c === 'no_free_phones' ? [409, 'no_free_phones'] : c === 'reuse_unavailable' ? [409, 'reuse_unavailable'] : c === 'bad_request' ? [400, 'invalid_request'] : [503, 'numbers_unavailable'];
const REASON_TEXT: Record<string, string> = { admin_refund: 'Votre commande a été remboursée par le support', user_cancel: 'Votre annulation a été acceptée', timeout: 'Aucun code n’est arrivé dans le délai', number_used: 'Le numéro a été signalé comme inutilisable', order_closed: 'La commande a été clôturée', purchase_not_found: 'L’achat n’a pas abouti' };

export function view(id: string, o: any) {
  const has = ['waiting', 'received', 'preparing'].includes(o.status);
  return { id, kind: o.kind ?? 'buy', service: o.service, serviceName: o.serviceName ?? o.service, country: o.country, countryName: countryName(o.country), operator: o.operator ?? 'any', voice: o.voice ?? 0, status: o.status,
    phone: has && o.phone ? o.phone : null, code: o.code ?? null, smsText: o.smsText ?? null, expiresAt: o.status === 'waiting' ? o.expiresAt ?? null : null, priceUsd: (num(o.chargeUnits) / 1e6).toFixed(2), reusePriceUsd: ((o.kind === 'assigned' && num(o.rebuyUnits) > 0 ? num(o.rebuyUnits) : num(o.chargeUnits)) / 1e6).toFixed(2), error: o.error ?? null, providerError: o.providerError ?? null, refunded: !!o.refunded,
    canReuse: o.status === 'received' && !!o.national && (o.voice ?? 0) === 0, createdAt: o.requestedAt ?? 0 };
}

const OK_SERVICE = /^[A-Za-z0-9_-]{1,40}$/, OK_COUNTRY = /^[A-Za-z]{2}$/, OK_OPERATOR = /^[A-Za-z0-9_.-]{1,60}$/;
async function create(uid: string, i: NewOrder, kind: 'buy' | 'reuse', src?: { national: string; chargeUnits: number; serviceName: string }) {
  if (!smspvaEnabled()) throw new HttpError(503, 'smspva_disabled');
  const voice = (i.voice ?? 0) as Voice;
  if (!OK_SERVICE.test(i.service) || !OK_COUNTRY.test(i.country) || (i.operator && !OK_OPERATOR.test(i.operator)) || ![0, 1, 2].includes(voice)) throw new HttpError(400, 'invalid_request');
  const country = i.country.toUpperCase(), operator = i.operator || 'any';
  const id = `${uid}_${i.ref}`, ref = oref(id);
  const prior = await ref.get(); if (prior.exists) return view(id, prior.data());   // même référence = même commande : un double clic ne débite jamais deux fois
  let chargeUnits: number, providerUnits = 0, serviceName = i.service;
  if (src) { chargeUnits = src.chargeUnits; serviceName = src.serviceName; }
  else {
    try { const q = await quote(country, i.service, operator, voice); chargeUnits = q.chargeUnits; providerUnits = q.providerUnits; serviceName = q.serviceName; }
    catch (e) { if (e instanceof SpvError) { const [s, c] = publicError(e.code === 'order_not_found' ? 'bad_request' : e.code); throw new HttpError(s, c, { providerError: providerText(e) }); } throw e; }
    await assertStock(country, i.service, operator);   // disponibilité EN DIRECT avant toute réservation d'argent
    try { await assertProviderFunds(providerUnits); } catch (e) { if (e instanceof SpvError) { const [st, c] = publicError(e.code); throw new HttpError(st, c, { providerError: providerText(e) }); } throw e; }
  }
  const now = Date.now();
  await db.runTransaction(async tx => {
    const cur = await tx.get(ref); if (cur.exists) return;
    const bal = await readBal(tx, uid); const avail = num(bal.available); if (avail < chargeUnits) throw new HttpError(402, 'insufficient_balance');
    postEntry(tx, `sv_reserve_${id}`, uid, 'smspva_reserve', [{ account: `merchant:${uid}:available`, dir: 'debit', amount: chargeUnits }, { account: `merchant:${uid}:smspva_reserved`, dir: 'credit', amount: chargeUnits }], { orderId: id });
    writeBal(tx, uid, { ...bal, available: avail - chargeUnits, smspva_reserved: num(bal.smspva_reserved) + chargeUnits });
    tx.create(ref, { merchantId: uid, kind, service: i.service, serviceName, country, operator, voice, reuseNumber: src?.national ?? null, status: 'reserved', chargeUnits, quotedProviderUnits: providerUnits, requestedAt: now, updatedAt: now, lockUntil: 0, createdAt: FieldValue.serverTimestamp() });
  });
  return purchase(id);
}
export const createOrder = (uid: string, i: NewOrder) => create(uid, i, 'buy');
/** Aucun numéro libre : on refuse sans rien réserver. Si SMSPVA ne répond pas, l'achat tranchera (un échec = remboursement). */
async function assertStock(country: string, service: string, operator: string) {
  let a: Awaited<ReturnType<typeof availability>>; try { a = await availability(country, service); } catch { return; }
  const n = operator !== 'any' ? a.operators.find(o => o.name === operator)?.count ?? 0 : a.total;
  if (n < 1) throw new HttpError(409, 'no_free_phones');
}
/** Rachat d'un numéro déjà utilisé et payé (POST /activation/repeatnumber), au même prix : nouvelle commande, nouveau code. */
export async function reuseOrder(uid: string, sourceId: string, ref: string) {
  const o = (await oref(sourceId).get()).data();
  if (!o || o.merchantId !== uid) throw new HttpError(404, 'not_found'); if (o.status !== 'received' || !o.national || (o.voice ?? 0) !== 0) throw new HttpError(409, 'reuse_unavailable');
  let chargeUnits = num(o.chargeUnits), serviceName = o.serviceName ?? o.service;
  if (o.kind === 'assigned' || chargeUnits <= 0) {   // commande attribuée par l'administrateur (gratuite pour l'utilisateur) : le rachat est facturé au prix actuel du catalogue, jamais gratuit
    try { const q = await quote(o.country, o.service, o.operator, 0); chargeUnits = q.chargeUnits; serviceName = q.serviceName; } catch (e) { if (e instanceof SpvError) { const [st, c] = publicError(e.code === 'order_not_found' ? 'bad_request' : e.code); throw new HttpError(st, c, { providerError: providerText(e) }); } throw e; }
  }
  return create(uid, { ref, service: o.service, country: o.country, operator: o.operator }, 'reuse', { national: o.national, chargeUnits, serviceName });
}

/** Verrou court : un seul traitement à la fois par commande (un double appel de l'API de rachat créerait deux commandes chez SMSPVA). */
async function claim(id: string, statuses: string[]) {
  return db.runTransaction(async tx => {
    const s = await tx.get(oref(id)); const o = s.data(); const now = Date.now(); if (!o || !statuses.includes(o.status) || num(o.lockUntil) > now) return null;
    tx.update(oref(id), { lockUntil: now + LOCK_MS }); return o;
  });
}
const unlock = (id: string) => oref(id).update({ lockUntil: 0 }).catch(() => {});

async function purchase(id: string) {
  const o = await claim(id, ['reserved']); if (!o) return view(id, (await oref(id).get()).data());
  try {
    let p: ActNumber;
    if (o.kind === 'reuse') p = await sp.repeatNumber(o.reuseNumber, o.service);
    else p = o.operator && o.operator !== 'any' ? await sp.getNumberByOperator(o.country, o.service, o.operator, o.voice || undefined) : await sp.getNumber(o.country, o.service, o.voice || undefined);
    await attach(id, p, o.kind);
  } catch (e) {
    if (e instanceof SpvError && e.code === 'number_not_ready') {   // rachat : on refait LA MÊME demande au bout de retryAfter secondes
      await oref(id).update({ retryAt: Date.now() + Math.max(5, e.retryAfter) * 1000, lockUntil: 0, updatedAt: Date.now() }); return view(id, (await oref(id).get()).data());
    }
    if (e instanceof SpvError && !e.definitive) {
      await oref(id).update({ status: 'review', error: e.code, providerError: providerText(e), lockUntil: 0, updatedAt: Date.now() }); warn('smspva.purchase_uncertain', { orderId: id, code: e.code, detail: e.detail });
      await reconcileReview(id).catch(() => {}); return view(id, (await oref(id).get()).data());
    }
    const code = e instanceof SpvError ? e.code : 'provider_unauthorized';   // erreur locale avant tout appel (clé absente) : rien n'est parti chez SMSPVA
    const real = providerText(e); if (real) await oref(id).update({ providerError: real }).catch(() => {});   // l'erreur réelle de SMSPVA reste sur la commande (utilisateur et admin)
    await release(id, code);
    if (e instanceof SpvError && e.code === 'provider_balance') await alertOnce('balance', 'Compte SMSPVA à recharger', ['SMSPVA a refusé une commande de numéro : solde insuffisant. L’utilisateur a été remboursé automatiquement.', 'Rechargez le compte SMSPVA pour rétablir le service.'], await userRows(oref, id));
    if (!(e instanceof SpvError) || ['provider_balance', 'provider_unauthorized', 'provider_limited'].includes(e.code)) warn('smspva.provider_problem', { orderId: id, code, detail: e instanceof SpvError ? e.detail : String((e as Error)?.message) });   // l'exploitant lit l'alerte dans les journaux
    if (!(e instanceof SpvError)) throw e;
    const [status, pub] = publicError(e.code); throw new HttpError(status, pub, real ? { providerError: real } : undefined);
  }
  await unlock(id); return view(id, (await oref(id).get()).data());
}

async function attach(id: string, p: ActNumber, kind: string) {
  const national = String(p.phoneNumber ?? '').replace(/\D/g, '');
  await db.runTransaction(async tx => {
    const ref = oref(id); const o = (await tx.get(ref)).data(); if (!o || !['reserved', 'review'].includes(o.status)) return;
    tx.update(ref, { status: kind === 'reuse' ? 'preparing' : 'waiting', providerId: p.orderId, national, phone: `${cc(p.countryCode)}${national}`, providerPrice: typeof p.price === 'number' ? p.price : null,
      expiresAt: Date.now() + (num(p.orderExpireIn) > 0 ? num(p.orderExpireIn) : 15 * 60) * 1000, preparingSince: Date.now(), error: null, retryAt: null, lockUntil: 0, updatedAt: Date.now() });
  });
}

/** Remet le montant réservé sur le solde. Une seule fois par commande (statut vérifié dans la transaction, écriture comptable à identifiant unique). */
export async function release(id: string, reason: string) {
  let hadNumber = false, uid = '';
  const done = await db.runTransaction(async tx => {
    const ref = oref(id); const o = (await tx.get(ref)).data(); if (!o || !['reserved', 'review', 'preparing', 'waiting'].includes(o.status)) return false;
    const bal = await readBal(tx, o.merchantId), c = num(o.chargeUnits); hadNumber = !!o.providerId; uid = o.merchantId;
    postEntry(tx, `sv_release_${id}`, o.merchantId, 'smspva_release', [{ account: `merchant:${o.merchantId}:smspva_reserved`, dir: 'debit', amount: c }, { account: `merchant:${o.merchantId}:available`, dir: 'credit', amount: c }], { orderId: id, reason });
    writeBal(tx, o.merchantId, { ...bal, smspva_reserved: num(bal.smspva_reserved) - c, available: num(bal.available) + c });
    tx.update(ref, { status: 'failed', error: reason, refunded: true, refundedAt: Date.now(), lockUntil: 0, updatedAt: Date.now() }); return true;
  });
  if (done) await notify(uid, hadNumber ? 'Numéro remboursé' : 'Commande de numéro annulée', `${hadNumber ? (REASON_TEXT[reason] ?? 'La commande n’a pas abouti') + ' : le' : 'Votre achat n’a pas pu être effectué. Le'} montant a été remis sur votre solde.`).catch(() => {});
  return done;
}

/** Code reçu : le prix devient un revenu. Le règlement n'a lieu qu'une fois (statut « waiting » exigé). */
async function settle(id: string, code: string, text: string) {
  const done = await db.runTransaction(async tx => {
    const ref = oref(id); const o = (await tx.get(ref)).data(); if (!o || o.status !== 'waiting') return false;
    const bal = await readBal(tx, o.merchantId), c = num(o.chargeUnits);
    postEntry(tx, `sv_done_${id}`, o.merchantId, 'smspva_settle', [{ account: `merchant:${o.merchantId}:smspva_reserved`, dir: 'debit', amount: c }, { account: 'platform:revenue', dir: 'credit', amount: c }], { orderId: id });
    writeBal(tx, o.merchantId, { ...bal, smspva_reserved: num(bal.smspva_reserved) - c, smspva_spent: num(bal.smspva_spent) + c });
    tx.update(ref, { status: 'received', code, smsText: text, receivedAt: Date.now(), updatedAt: Date.now() }); return true;
  });
  if (done) { const o = (await oref(id).get()).data(); if (o) await notifyQuiet(o.merchantId, 'Code reçu sur votre numéro', `${o.phone ?? ''} : ${code || text}`, { title: 'Code reçu sur votre numéro', body: 'Connectez-vous pour le voir.' }, '/dashboard/smspva'); }
  return done;
}

/** Relit la commande chez SMSPVA et en tire les conséquences : code → règlement ; fermée / expirée / refusée → remboursement ; sinon on attend. */
export async function syncOrder(id: string) {
  const o = (await oref(id).get()).data(); if (!o) return; const now = Date.now();
  if (o.status === 'reserved') {
    if (o.kind === 'reuse' && o.retryAt) { if (now - num(o.requestedAt) > LOST_MS) { await release(id, 'purchase_not_found'); return; } if (now >= num(o.retryAt)) await purchase(id); return; }
    if (now - num(o.requestedAt) > STUCK_MS) { await oref(id).update({ status: 'review', error: 'provider_unavailable', updatedAt: now }); await reconcileReview(id); }
    return;
  }
  if (o.kind === 'assigned') { await syncAssigned(id, o); return; }
  if (o.status === 'review') { await reconcileReview(id); return; }
  if (o.status === 'preparing') { await prepare(id, o); return; }
  if (o.status !== 'waiting' || !o.providerId) return;
  try {
    const r = await sp.receiveSms(o.providerId, partner());
    if (r?.sms && (String(r.sms.code ?? '').trim() || String(r.sms.fullText ?? '').trim())) { await settle(id, String(r.sms.code ?? '').trim(), String(r.sms.fullText ?? '').slice(0, 300)); return; }
  } catch (e) {
    if (!(e instanceof SpvError)) return;
    if (e.code === 'order_not_found') { await release(id, 'purchase_not_found'); return; }
    if (e.code === 'order_closed') { await release(id, 'order_closed'); return; }
    if (e.code === 'provider_balance') { warn('smspva.sms_unpaid', { orderId: id, detail: e.detail }); await alertOnce('unpaid', 'SMS reçu mais compte SMSPVA à recharger', ['SMSPVA a reçu un SMS pour une commande mais ne peut pas le facturer : solde insuffisant. Rechargez le compte SMSPVA : le code sera alors livré à l’utilisateur. Sans recharge, il est remboursé à l’expiration.'], [...await userRows(oref, id), ['Commande', id]]); }   // SMS reçu mais SMSPVA ne peut pas le facturer
    else if (e.code !== 'sms_pending') return;   // erreur réseau ou serveur : on réessaiera
  }
  if (now > num(o.expiresAt) + GRACE_MS) await expire(id, o);
}
/** Le délai est dépassé et aucun code n'est arrivé : on annule chez SMSPVA puis on rembourse. */
async function expire(id: string, o: any) {
  try { await sp.cancelOrder(o.providerId); await release(id, 'timeout'); }
  catch (e) { if (e instanceof SpvError && (e.code === 'order_not_found' || e.code === 'order_closed')) await release(id, 'timeout'); else if (!(e instanceof SpvError) || e.definitive) warn('smspva.cancel_failed', { orderId: id, code: e instanceof SpvError ? e.code : 'error', detail: e instanceof SpvError ? e.detail : '' }); }
}
/** Rachat : le numéro est-il prêt (statusphone) ? Alors on démarre la réception (startsms) et on attend le code. */
async function prepare(id: string, o: any) {
  try {
    const st = await sp.getPhoneStatus(o.providerId);
    if (st?.ready) { const s = await sp.startSms(o.providerId); await oref(id).update({ status: 'waiting', expiresAt: Date.now() + (num(s?.orderExpireIn) > 0 ? num(s?.orderExpireIn) : 15 * 60) * 1000, updatedAt: Date.now() }); return; }
  } catch (e) {
    if (e instanceof SpvError && (e.code === 'order_not_found' || e.code === 'order_closed')) { await release(id, 'purchase_not_found'); return; }
    if (e instanceof SpvError && e.code === 'provider_balance') warn('smspva.provider_problem', { orderId: id, code: e.code, detail: e.detail });
    else if (!(e instanceof SpvError && (e.code === 'phone_not_ready'))) return;   // erreur passagère : on réessaiera
  }
  if (Date.now() - num(o.preparingSince) > PREPARE_MS) { try { await sp.cancelOrder(o.providerId); } catch { /* déjà fermée ou injoignable : on rembourse quand même, aucun code n'a été livré */ } await release(id, 'timeout'); }
}

/** Achat d'issue incertaine. Rachat : on cherche la commande par son numéro dans les commandes en cours. Achat : pas de référence fiable, on attend 20 minutes puis on rembourse. */
export async function reconcileReview(id: string): Promise<'attached' | 'released' | 'pending' | 'skipped'> {
  const o = (await oref(id).get()).data(); if (!o || !['review', 'reserved'].includes(o.status)) return 'skipped';
  if (o.kind === 'reuse' && o.reuseNumber) {
    try {
      const list = (await sp.getOrders())?.orders ?? [];
      for (const c of list) {
        if (String(c.phoneNumber).replace(/\D/g, '') !== o.reuseNumber || !c.orderId) continue;
        const taken = await db.collection(col).where('providerId', '==', c.orderId).limit(1).get(); if (!taken.empty) continue;
        if (c.orderId === (await sourceProviderId(o))) continue;   // la commande d'origine n'est pas le rachat
        await attach(id, { orderId: c.orderId, phoneNumber: c.phoneNumber, countryCode: c.countryCode, orderExpireIn: c.orderExpireIn }, 'reuse'); return 'attached';
      }
    } catch { return 'pending'; }
  }
  if (Date.now() - num(o.requestedAt) > LOST_MS) { await release(id, 'purchase_not_found'); return 'released'; }
  return 'pending';
}
async function sourceProviderId(o: any): Promise<number | null> {
  const s = await db.collection(col).where('national', '==', o.reuseNumber).limit(20).get();
  const ids = s.docs.map(d => d.data()).filter(d => d.merchantId === o.merchantId && d.kind !== 'reuse').map(d => d.providerId).filter((x: unknown) => typeof x === 'number'); return ids.length ? Math.max(...(ids as number[])) : null;
}

const owned = async (uid: string, id: string) => { const o = (await oref(id).get()).data(); if (!o || o.merchantId !== uid) throw new HttpError(404, 'not_found'); return o; };
async function stop(uid: string, id: string, act: (orderId: number) => Promise<unknown>, reason: string) {
  const o = await owned(uid, id); if (o.kind === 'assigned') return view(id, o);   // attribuée par l'administrateur : rien n'a été débité, rien à annuler
  if (o.status !== 'waiting' && o.status !== 'preparing') { if (o.status === 'reserved' || o.status === 'review') throw new HttpError(409, 'order_pending'); return view(id, o); }
  try { await act(o.providerId); await release(id, reason); }
  catch (e) {
    if (!(e instanceof SpvError)) throw e;
    if (e.code === 'order_not_found' || e.code === 'order_closed') await release(id, 'timeout');
    else { await syncOrder(id); if ((await oref(id).get()).data()?.status === 'waiting') throw new HttpError(503, 'numbers_unavailable'); }   // le code est peut-être arrivé entre-temps : pas de remboursement, on le montre
  }
  return view(id, (await oref(id).get()).data());
}
/** Annulation par l'utilisateur (PUT /activation/cancelorder) : remboursement immédiat. */
export const cancelOrder = (uid: string, id: string) => stop(uid, id, sp.cancelOrder, 'user_cancel');
/** « Numéro inutilisable » (PUT /activation/blocknumber) : le numéro est signalé à SMSPVA, l'utilisateur est remboursé. */
export const reportUsed = (uid: string, id: string) => stop(uid, id, sp.blockNumber, 'number_used');

export async function getOrder(uid: string, id: string) { await owned(uid, id); await syncOrder(id); return view(id, (await oref(id).get()).data()); }

/** Filet de sécurité planifié (cron) : rembourse même si l'utilisateur a quitté la page. */
export async function sweep() {
  const out = { checked: 0, errors: 0 };
  for (const status of ['waiting', 'preparing', 'review', 'reserved']) {
    const s = await db.collection(col).where('status', '==', status).limit(200).get();
    for (const d of s.docs) { try { await syncOrder(d.id); out.checked++; } catch (e) { out.errors++; warn('smspva.sweep_error', { orderId: d.id, error: String((e as Error).message) }); } }
  }
  return out;
}

/** Commande attribuée par l'administrateur : jamais de réservation ni de remboursement (aucun argent de l'utilisateur en jeu). On lit seulement le code chez SMSPVA. */
async function syncAssigned(id: string, o: any) {
  if (o.status !== 'waiting' || !o.providerId) return;
  try {
    const r = await sp.receiveSms(o.providerId, partner());
    if (r?.sms && (String(r.sms.code ?? '').trim() || String(r.sms.fullText ?? '').trim())) await oref(id).update({ status: 'received', code: String(r.sms.code ?? '').trim(), smsText: String(r.sms.fullText ?? '').slice(0, 300), receivedAt: Date.now(), updatedAt: Date.now() });
  } catch (e) {
    if (e instanceof SpvError && (e.code === 'order_not_found' || e.code === 'order_closed')) await oref(id).update({ status: 'failed', error: 'order_closed', updatedAt: Date.now() });
  }
}
/** Numéro saisi → chiffres NATIONAUX (comme SMSPVA, sans indicatif). L'indicatif n'est retiré que s'il est écrit avec « + » ou « 00 » ; sinon le numéro est pris tel quel. */
export function nationalOf(input: string): { national: string; dial: string | null } {
  const t = String(input).trim();
  if (/^(\+|00)/.test(t)) { const p = parsePhoneNumberFromString(t.replace(/^00/, '+')); if (p) return { national: String(p.nationalNumber), dial: '+' + p.countryCallingCode }; }
  return { national: t.replace(/\D/g, ''), dial: null };
}
export type Assign = { merchantId: string; phone: string; service: string; country: string; providerId?: number; code?: string; smsText?: string };
/** ADMIN : rattache à un utilisateur un numéro acheté directement chez SMSPVA, pour qu'il le voie (et le code) dans son compte. Gratuit pour l'utilisateur, aucune écriture comptable. Rejouable : même numéro + même service = même commande. */
export async function assignOrder(adminUid: string, i: Assign) {
  if (!smspvaEnabled()) throw new HttpError(503, 'smspva_disabled');
  const { national, dial: givenDial } = nationalOf(i.phone), service = String(i.service).trim(), country = String(i.country).trim().toUpperCase(), code = String(i.code ?? '').trim().slice(0, 40);
  if (!/^\d{5,15}$/.test(national) || !OK_SERVICE.test(service) || !OK_COUNTRY.test(country)) throw new HttpError(400, 'invalid_request');
  if (!(await db.doc(`merchants/${i.merchantId}`).get()).exists) throw new HttpError(404, 'merchant_not_found');
  let providerId = Number.isInteger(i.providerId) && i.providerId! > 0 ? i.providerId! : 0, expiresIn = 0, text = String(i.smsText ?? '').slice(0, 300), foundCode = code;
  const soft = async <T,>(f: () => Promise<T>) => { try { return await f(); } catch { return null; } };
  if (!providerId) { const st = await soft(() => sp.getNumberStatus(national, service)); if (st?.orderId) providerId = Number(st.orderId); }   // retrouve la commande chez SMSPVA d'après le numéro (méthode numberstatus)
  if (providerId) {
    const cur = (await soft(() => sp.getOrders()))?.orders?.find(c => Number(c.orderId) === providerId); if (cur) { expiresIn = num(cur.orderExpireIn); if (!foundCode && cur.sms) { foundCode = String(cur.sms.code ?? '').trim(); text = text || String(cur.sms.fullText ?? '').slice(0, 300); } }
    if (!foundCode) { const r = await soft(() => sp.receiveSms(providerId, partner())); if (r?.sms) { foundCode = String(r.sms.code ?? '').trim(); text = text || String(r.sms.fullText ?? '').slice(0, 300); } }
  }
  const id = `${i.merchantId}_adm_${providerId || national}_${service}`.replace(/[^A-Za-z0-9_-]/g, ''), ref = oref(id), now = Date.now();
  const q = await soft(() => quote(country, service)); const dial = givenDial ?? dialCode(country);
  const data = { merchantId: i.merchantId, kind: 'assigned', assignedBy: adminUid, service, serviceName: q?.serviceName ?? service, country, operator: 'any', voice: 0, national, phone: `${dial}${national}`, providerId: providerId || null, chargeUnits: 0, rebuyUnits: q?.chargeUnits ?? 0, quotedProviderUnits: 0,
    status: foundCode ? 'received' : providerId ? 'waiting' : 'failed', ...(foundCode ? { code: foundCode, smsText: text, receivedAt: now } : {}), ...(!foundCode && !providerId ? { error: 'order_closed' } : {}), expiresAt: expiresIn > 0 ? now + expiresIn * 1000 : now + 15 * 60_000, requestedAt: now, updatedAt: now, lockUntil: 0 };
  const prior = await ref.get();
  if (prior.exists) { if (foundCode && prior.data()?.status !== 'received') await ref.update({ status: 'received', code: foundCode, smsText: text, receivedAt: now, updatedAt: now, error: null }); }
  else await ref.set({ ...data, createdAt: FieldValue.serverTimestamp() });
  await audit(adminUid, 'smspva.assign', { orderId: id, merchantId: i.merchantId, service, country, providerId: providerId || null, hasCode: !!foundCode });
  await notify(i.merchantId, 'Numéro ajouté à votre compte', `Votre numéro ${data.phone} est disponible dans « Mes numéros virtuels ».`).catch(() => {});
  return { id, status: (await ref.get()).data()?.status as string, providerId: providerId || null, hasCode: !!foundCode };
}
/** ADMIN : rembourse une commande restée bloquée (numéro jamais livré, code jamais arrivé). Annule d'abord chez SMSPVA quand la commande y existe encore ; le remboursement n'a lieu qu'une fois. */
export async function adminRefund(adminUid: string, id: string) {
  const o = (await oref(id).get()).data(); if (!o) throw new HttpError(404, 'not_found'); if (o.kind === 'assigned') throw new HttpError(409, 'not_refundable');
  if (o.providerId && ['waiting', 'preparing'].includes(o.status)) { try { await sp.cancelOrder(o.providerId); } catch { /* déjà fermée ou injoignable : décision de l'administrateur */ } }
  const done = await release(id, 'admin_refund'); await audit(adminUid, 'smspva.refund', { orderId: id, merchantId: o.merchantId, done }); return done;
}
/** Synchronise (code, expiration, remboursement) les commandes ouvertes d'UN utilisateur : appelé à l'ouverture de son historique, pour qu'aucune commande ne reste bloquée même sans tâche planifiée. */
export async function syncMine(uid: string) {
  for (const status of ['waiting', 'preparing', 'review', 'reserved']) {
    const s = await db.collection(col).where('merchantId', '==', uid).where('status', '==', status).limit(10).get();
    await Promise.allSettled(s.docs.map(d => syncOrder(d.id)));
  }
}
