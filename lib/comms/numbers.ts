// Numéros : recherche en direct chez les fournisseurs, achat depuis le portefeuille, renouvellement mensuel et résiliation.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { warn } from '../log';
import { SITE } from '../site';
import { CommsConfig, clicksendReady, commsConfig, hookKey, twilioReady } from './config';
import { clicksend, Provider, ProviderError, twilio } from './providers';
import { finish, reserve } from './money';
import { sellUnits } from './pricing';
import { purgeMedia } from './media';
import { purgeEvents } from './events';
import { dossierRef, refreshDossier, regulations } from './compliance';
export const MONTH = 30 * 86_400_000;
export const numRef = (id: string) => db.doc(`comms_numbers/${id}`);
const TYPES = { local: 'Local', mobile: 'Mobile', national: 'National', tollfree: 'TollFree' } as const;
export type NumType = keyof typeof TYPES;
/** Justificatifs demandés : aucun, adresse, dossier d'identité, ou informations d'entreprise (Australie). */
export type Needs = '' | 'address' | 'dossier' | 'registration';
export type Offer = { key: string; number: string; country: string; type: string; locality: string; sms: boolean; mms: boolean; inbound: boolean; needs: Needs; setupUnits: number; monthlyUnits: number; setupCost: number; monthlyCost: number; provider: Provider };
export type Filter = { contains?: string; areaCode?: string };
const offerKey = (p: Provider, n: string) => crypto.createHash('sha256').update(`${p}|${n}`).digest('hex').slice(0, 24);
const sell = (cost: number, c: CommsConfig) => (cost > 0 ? sellUnits(cost, c.numberMarginBps, 0.1) : 0);
async function twilioOffers(c: CommsConfig, country: string, type: NumType, filter: Filter): Promise<Offer[]> {
  const t = twilio(c), pricing = await t.numberPricing(country);
  if (String(pricing.price_unit ?? '').toUpperCase() !== 'USD') return [];
  const want = type === 'tollfree' ? 'toll free' : type;
  const price = Number((pricing.phone_number_prices ?? []).find((p: any) => String(p.number_type).toLowerCase() === want)?.current_price);
  if (!(price > 0)) return [];
  const monthlyCost = Math.ceil(price * 1e6);
  let list: any[]; try { list = (await t.available(country, TYPES[type], filter)).available_phone_numbers ?? []; } catch (e) { if (e instanceof ProviderError && e.status === 404) return []; throw e; }
  if (!list.length) return [];
  const regulated = (await regulations(country, type)).length > 0;
  return list.map(n => ({ key: offerKey('twilio', n.phone_number), provider: 'twilio' as const, number: n.phone_number, country, type, locality: String(n.locality || n.region || ''),
    sms: !!(n.capabilities?.SMS ?? n.capabilities?.sms), mms: !!(n.capabilities?.MMS ?? n.capabilities?.mms), inbound: !!(n.capabilities?.SMS ?? n.capabilities?.sms),
    needs: (regulated ? 'dossier' : (n.address_requirements ?? 'none') === 'none' ? '' : 'address') as Needs,
    setupUnits: 0, setupCost: 0, monthlyCost, monthlyUnits: sell(monthlyCost, c) })).filter(o => o.sms);
}
async function clicksendOffers(c: CommsConfig, country: string): Promise<Offer[]> {
  const r = await clicksend(c).search(country);
  // Proposé uniquement si le fournisseur donne le prix en USD dans la réponse : jamais de tarif supposé.
  if (String(r?.data?._currency?.currency_name_short ?? '') !== 'USD') return [];
  return (r?.data?.data ?? []).flatMap((n: any) => {
    const num = String(n.dedicated_number ?? ''), monthlyCost = Math.ceil(Number(n._price_monthly ?? n.price_monthly) * 1e6), setupCost = Math.ceil(Number(n._price_setup ?? n.price_setup ?? 0) * 1e6);
    if (!/^\+?\d{7,15}$/.test(num) || !(monthlyCost > 0) || !(setupCost >= 0)) return [];
    const number = num.startsWith('+') ? num : '+' + num;
    return [{ key: offerKey('clicksend', number), provider: 'clicksend' as const, number, country, type: 'mobile', locality: '', sms: true, mms: false, inbound: true, needs: (country === 'AU' ? 'registration' : '') as Needs, setupCost, setupUnits: sell(setupCost, c), monthlyCost, monthlyUnits: sell(monthlyCost, c) }];
  });
}
export async function searchNumbers(country: string, type: NumType, filter: Filter = {}): Promise<Offer[]> {
  if (!/^[A-Z]{2}$/.test(country) || !(type in TYPES)) throw new HttpError(400, 'invalid_request');
  const c = await commsConfig(), jobs: Promise<Offer[]>[] = [];
  if (twilioReady(c)) jobs.push(twilioOffers(c, country, type, filter));
  if (clicksendReady(c) && type === 'mobile' && !filter.contains && !filter.areaCode) jobs.push(clicksendOffers(c, country));
  if (!jobs.length) throw new HttpError(503, 'numbers_unavailable');
  const res = await Promise.allSettled(jobs);
  if (res.every(r => r.status === 'rejected')) { warn('comms.search_failed', { message: String((res[0] as PromiseRejectedResult).reason?.message) }); throw new HttpError(502, 'provider_unavailable'); }
  return res.flatMap(r => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => a.monthlyUnits - b.monthlyUnits);
}
/** Pays où des numéros sont proposés, lus chez le fournisseur. */
export async function numberCountries(): Promise<string[]> {
  const c = await commsConfig(); if (!twilioReady(c)) return [];
  return ((await twilio(c).countries()).countries ?? []).map((x: any) => String(x.country_code)).filter((x: string) => /^[A-Z]{2}$/.test(x));
}
const twilioHooks = () => ({ SmsUrl: `${SITE}/api/webhooks/twilio/inbound`, SmsMethod: 'POST' });
export type BuyInput = { country: string; type: NumType; key: string; requestId: string; maxUnits: number; autoRenew: boolean; dossierId?: string; registration?: Record<string, string>; substitute?: boolean };
/** Achat immédiat, ou mise en attente (fonds réservés) tant que le dossier est en cours de vérification. */
export async function buyNumber(uid: string, o: BuyInput) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(o.requestId)) throw new HttpError(400, 'invalid_request');
  const id = `${uid}_${o.requestId}`, ref = numRef(id);
  const prior = (await ref.get()).data(); if (prior) return { id, status: prior.status };
  const offer = (await searchNumbers(o.country, o.type)).find(x => x.key === o.key);   // disponibilité et prix relus au moment de l'achat
  if (!offer) throw new HttpError(409, 'number_unavailable');
  const total = offer.setupUnits + offer.monthlyUnits; if (total > o.maxUnits) throw new HttpError(409, 'price_changed');
  let dossier: FirebaseFirestore.DocumentData | undefined;
  if (offer.needs === 'dossier' || offer.needs === 'address') {
    dossier = o.dossierId ? (await dossierRef(o.dossierId).get()).data() : undefined;
    if (!dossier || dossier.merchantId !== uid || dossier.country !== offer.country || dossier.numberType !== offer.type || !['pending', 'approved'].includes(dossier.status) || (offer.needs === 'dossier' && !dossier.bundleSid)) throw new HttpError(409, 'dossier_required');
  }
  if (offer.needs === 'registration' && !o.registration) throw new HttpError(409, 'registration_required');
  const waiting = dossier?.status === 'pending';
  await reserve(uid, id, total, ref, { provider: offer.provider, number: offer.number, country: offer.country, type: offer.type, status: waiting ? 'awaiting' : 'pending', inbound: offer.inbound, sms: offer.sms, mms: offer.mms,
    setupUnits: offer.setupUnits, monthlyUnits: offer.monthlyUnits, monthlyCost: offer.monthlyCost, costUnits: offer.setupCost + offer.monthlyCost, autoRenew: o.autoRenew === true,
    ...(dossier ? { dossierId: o.dossierId, substitute: o.substitute === true } : {}) });
  if (waiting) return { id, status: 'awaiting' };
  return purchase(id, offer.provider, offer.number, dossier, o.registration);
}
async function purchase(id: string, provider: Provider, number: string, dossier?: FirebaseFirestore.DocumentData, registration?: Record<string, string>) {
  const ref = numRef(id), c = await commsConfig();
  try {
    let sid = '';
    if (provider === 'twilio') sid = String((await twilio(c).buy({ PhoneNumber: number, FriendlyName: id.slice(0, 64), ...twilioHooks(), ...(dossier?.addressSid ? { AddressSid: dossier.addressSid } : {}), ...(dossier?.bundleSid ? { BundleSid: dossier.bundleSid } : {}) })).sid ?? '');
    else await clicksend(c).buy(number, registration);
    await activate(id, sid); return { id, status: 'active' };
  } catch (e) {
    if (e instanceof ProviderError) { await finish(id, ref, false, { status: 'failed', error: e.code }); throw new HttpError(409, dossier ? 'dossier_refused' : 'number_unavailable'); }
    warn('comms.buy_unknown', { id, message: (e as Error).message }); return { id, status: 'pending' };
  }
}
/** Applique la décision d'un dossier : achat automatique des commandes en attente, ou remboursement. */
export async function settleDossier(dossierId: string) {
  const changed = await refreshDossier(dossierId);
  const d = (changed?.dossier ?? (await dossierRef(dossierId).get()).data()) as FirebaseFirestore.DocumentData | undefined; if (!d || d.status === 'pending' || d.status === 'draft') return;
  if (changed) await notify(d.merchantId, changed.status === 'approved' ? 'Justificatifs acceptés' : 'Justificatifs refusés', changed.status === 'approved' ? 'Votre dossier est validé.' : 'Votre dossier a été refusé. Vérifiez vos informations et envoyez un nouveau dossier.').catch(() => {});
  const orders = (await db.collection('comms_numbers').where('dossierId', '==', dossierId).get()).docs.filter(x => x.data().status === 'awaiting');
  for (const o of orders) {
    const n = o.data();
    if (d.status === 'rejected') { await finish(o.id, o.ref, false, { status: 'failed', error: 'dossier_rejected' }); continue; }
    const offers = await searchNumbers(n.country, n.type);
    // Numéro demandé, sinon (si le client l'a accepté) un numéro équivalent au même prix : le montant réservé ne change jamais.
    const same = (x: Offer) => x.provider === n.provider && x.setupUnits === n.setupUnits && x.monthlyUnits === n.monthlyUnits;
    const pick = offers.find(x => x.number === n.number && same(x)) ?? (n.substitute ? offers.find(same) : undefined);
    const claimed = await db.runTransaction(async tx => { const cur = (await tx.get(o.ref)).data(); if (cur?.status !== 'awaiting') return false; tx.update(o.ref, { status: 'pending', boughtAtMs: Date.now(), ...(pick ? { number: pick.number, monthlyCost: pick.monthlyCost, costUnits: pick.setupCost + pick.monthlyCost } : {}) }); return true; });
    if (!claimed) continue;
    if (!pick) { await finish(o.id, o.ref, false, { status: 'failed', error: 'gone' }); await notify(n.merchantId, 'Numéro plus disponible', `Le numéro ${n.number} n’est plus libre : vous avez été remboursé. Votre dossier reste valable pour en choisir un autre.`).catch(() => {}); continue; }
    await purchase(o.id, pick.provider, pick.number, d).catch(e => warn('comms.auto_buy_failed', { id: o.id, message: (e as Error).message }));
  }
}
/** Passage du cron : relit les dossiers en attente de décision et les commandes qui en dépendent. */
export async function sweepDossiers() {
  const waiting = await db.collection('comms_numbers').where('status', '==', 'awaiting').get();
  const pending = await db.collection('comms_compliance').where('status', '==', 'pending').get();
  const ids = new Set<string>([...pending.docs.map(d => d.id), ...waiting.docs.map(d => d.data().dossierId as string)]);
  for (const id of ids) await settleDossier(id).catch(e => warn('comms.dossier_settle_failed', { id, message: (e as Error).message }));
  return ids.size;
}
/** Règle de réception ClickSend propre à chaque numéro : le numéro figure dans notre adresse, on ne dépend d'aucun champ non documenté. */
async function hookClicksend(number: string) {
  try { const cs = clicksend(await commsConfig()), url = `${SITE}/api/webhooks/clicksend/${await hookKey()}/inbound?n=${encodeURIComponent(number)}`;
    if (!((await cs.inboundRules()).data?.data ?? []).some((r: any) => r.action_address === url)) await cs.inboundRule(url, number);
  } catch (e) { warn('comms.hook_failed', { message: (e as Error).message }); await alertAdmins('Réception SMS à vérifier', ['La règle de réception du numéro n’a pas pu être créée chez ClickSend.'], [['Numéro', number]]); }
}
async function activate(id: string, sid: string) {
  const ref = numRef(id), before = (await ref.get()).data();
  if (before?.provider === 'clicksend' && before.status === 'pending') await hookClicksend(before.number);
  if (await finish(id, ref, true, { status: 'active', sid, nextAt: Date.now() + MONTH })) { const n = (await ref.get()).data()!; await notify(n.merchantId, 'Numéro activé', `Votre numéro ${n.number} est actif.`).catch(() => {}); }
}
export async function setAutoRenew(uid: string, id: string, autoRenew: boolean) {
  const n = (await numRef(id).get()).data(); if (!n || n.merchantId !== uid) throw new HttpError(404, 'not_found');
  await numRef(id).set({ autoRenew }, { merge: true });
}
/** Débite un mois (idempotent par échéance). false : solde insuffisant. */
export async function renew(uid: string, id: string) {
  return db.runTransaction(async tx => {
    const ref = numRef(id), n = (await tx.get(ref)).data(); if (!n || n.merchantId !== uid || !['active', 'pastdue'].includes(n.status) || n.adminAssigned) throw new HttpError(404, 'not_found');
    const bal = await readBal(tx, uid), c = n.monthlyUnits as number, cost = Math.min(c, n.monthlyCost as number);
    if (c > bal.available) return false;
    postEntry(tx, `cm_renew_${id}_${n.nextAt}`, uid, 'comms_renew', [{ account: `merchant:${uid}:available`, dir: 'debit', amount: c }, { account: 'central:funds', dir: 'credit', amount: cost }, ...(c > cost ? [{ account: 'platform:revenue', dir: 'credit' as const, amount: c - cost }] : [])], { orderId: id });
    writeBal(tx, uid, { ...bal, available: bal.available - c, comms_spent: (bal.comms_spent ?? 0) + c });
    tx.update(ref, { status: 'active', nextAt: (n.nextAt as number) + MONTH, warnedAt: null });
    return true;
  });
}
/** Résiliation : possible par API chez Twilio seulement. ClickSend n'offre pas de point d'accès documenté : la demande est transmise à l'administrateur. */
export async function releaseNumber(uid: string, id: string) {
  const ref = numRef(id), n = (await ref.get()).data(); if (!n || n.merchantId !== uid || !['active', 'pastdue', 'awaiting'].includes(n.status)) throw new HttpError(404, 'not_found');
  if (n.status === 'awaiting') { await finish(id, ref, false, { status: 'released', releasedAtMs: Date.now() }); return; }   // annulation avant achat : remboursement intégral
  if (n.provider === 'twilio' && n.sid) await twilio(await commsConfig()).release(n.sid);
  else if (n.provider === 'clicksend') await alertAdmins('Numéro à résilier chez ClickSend', ['Résiliez ce numéro dans le tableau de bord ClickSend pour arrêter sa facturation.'], [['Numéro', n.number]]);
  await ref.set({ status: 'released', releasedAtMs: Date.now() }, { merge: true });
}
/** Passage du cron : achats incertains, échéances à venir, renouvellements, impayés puis résiliation après le délai de grâce. */
export async function sweepNumbers(now = Date.now()) {
  const out = { activated: 0, renewed: 0, released: 0 }, c = await commsConfig();
  if (twilioReady(c)) await sweepDossiers().catch(e => warn('comms.dossier_sweep_failed', { message: (e as Error).message }));
  const s = await db.collection('comms_numbers').where('status', 'in', ['pending', 'active', 'pastdue']).get();
  for (const d of s.docs) {
    const n = d.data();
    try {
      if (n.status === 'pending') {
        const since = now - (n.boughtAtMs ?? n.createdAtMs);
        if (since < 2 * 60_000) continue;
        const hit = n.provider === 'twilio' ? (await twilio(c).owned(n.number)).incoming_phone_numbers?.[0] : ((await clicksend(c).owned()).data?.data ?? []).find((x: any) => String(x.dedicated_number).replace('+', '') === n.number.slice(1));
        if (hit) { await activate(d.id, String(hit.sid ?? '')); out.activated++; }
        else if (since > 3600_000) await finish(d.id, d.ref, false, { status: 'failed', error: 'not_purchased' });
        continue;
      }
      if (n.adminAssigned || !n.nextAt) continue;
      if (now < n.nextAt) { if (n.nextAt - now < 5 * 86_400_000 && !n.warnedAt) { await d.ref.set({ warnedAt: now }, { merge: true }); await notify(n.merchantId, 'Numéro bientôt à échéance', `Le numéro ${n.number} arrive à échéance. ${n.autoRenew ? 'Il sera renouvelé avec votre solde.' : 'Renouvelez-le depuis votre espace pour le garder.'}`); } continue; }
      if (n.autoRenew && await renew(n.merchantId, d.id)) { out.renewed++; continue; }
      if (n.status !== 'pastdue') { await d.ref.set({ status: 'pastdue' }, { merge: true }); await notify(n.merchantId, 'Numéro en retard de paiement', `Renouvelez le numéro ${n.number} sous ${c.graceDays} jours, sinon il sera résilié.`); }
      else if (now - n.nextAt > c.graceDays * 86_400_000) { await releaseNumber(n.merchantId, d.id); out.released++; await notify(n.merchantId, 'Numéro résilié', `Le numéro ${n.number} a été résilié faute de renouvellement.`); }
    } catch (e) { warn('comms.number_sweep_failed', { id: d.id, message: (e as Error).message }); }
  }
  await purgeMedia(now).catch(() => {}); await purgeEvents(now).catch(() => {});
  return out;
}
