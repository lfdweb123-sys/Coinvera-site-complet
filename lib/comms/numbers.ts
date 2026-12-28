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
export const MONTH = 30 * 86_400_000;
export const numRef = (id: string) => db.doc(`comms_numbers/${id}`);
const TYPES = { local: 'Local', mobile: 'Mobile', tollfree: 'TollFree' } as const;
export type NumType = keyof typeof TYPES;
export type Offer = { key: string; number: string; country: string; type: string; locality: string; sms: boolean; inbound: boolean; setupUnits: number; monthlyUnits: number; setupCost: number; monthlyCost: number; provider: Provider };
const offerKey = (p: Provider, n: string) => crypto.createHash('sha256').update(`${p}|${n}`).digest('hex').slice(0, 24);
const sell = (cost: number, c: CommsConfig) => (cost > 0 ? sellUnits(cost, c.numberMarginBps, 0.1) : 0);
async function twilioOffers(c: CommsConfig, country: string, type: NumType): Promise<Offer[]> {
  const t = twilio(c), pricing = await t.numberPricing(country);
  if (String(pricing.price_unit ?? '').toUpperCase() !== 'USD') return [];
  const want = type === 'tollfree' ? 'toll free' : type;
  const price = Number((pricing.phone_number_prices ?? []).find((p: any) => String(p.number_type).toLowerCase() === want)?.current_price);
  if (!(price > 0)) return [];
  const monthlyCost = Math.ceil(price * 1e6);
  let list: any[]; try { list = (await t.available(country, TYPES[type])).available_phone_numbers ?? []; } catch (e) { if (e instanceof ProviderError && e.status === 404) return []; throw e; }
  // Les numéros exigeant une adresse ou un dossier réglementaire ne sont pas proposés : leur achat échouerait.
  return list.filter(n => (n.address_requirements ?? 'none') === 'none').map(n => ({ key: offerKey('twilio', n.phone_number), provider: 'twilio' as const, number: n.phone_number, country, type, locality: String(n.locality || n.region || ''),
    sms: !!(n.capabilities?.SMS ?? n.capabilities?.sms), inbound: !!(n.capabilities?.SMS ?? n.capabilities?.sms), setupUnits: 0, setupCost: 0, monthlyCost, monthlyUnits: sell(monthlyCost, c) })).filter(o => o.sms);
}
async function clicksendOffers(c: CommsConfig, country: string): Promise<Offer[]> {
  const r = await clicksend(c).search(country);
  // Proposé uniquement si le fournisseur donne le prix en USD dans la réponse : jamais de tarif supposé.
  if (String(r?.data?._currency?.currency_name_short ?? '') !== 'USD') return [];
  return (r?.data?.data ?? []).flatMap((n: any) => {
    const num = String(n.dedicated_number ?? ''), monthlyCost = Math.ceil(Number(n._price_monthly ?? n.price_monthly) * 1e6), setupCost = Math.ceil(Number(n._price_setup ?? n.price_setup ?? 0) * 1e6);
    if (!/^\+?\d{7,15}$/.test(num) || !(monthlyCost > 0) || !(setupCost >= 0)) return [];
    const number = num.startsWith('+') ? num : '+' + num;
    return [{ key: offerKey('clicksend', number), provider: 'clicksend' as const, number, country, type: 'mobile', locality: '', sms: true, inbound: true, setupCost, setupUnits: sell(setupCost, c), monthlyCost, monthlyUnits: sell(monthlyCost, c) }];
  });
}
export async function searchNumbers(country: string, type: NumType): Promise<Offer[]> {
  if (!/^[A-Z]{2}$/.test(country) || !(type in TYPES)) throw new HttpError(400, 'invalid_request');
  const c = await commsConfig(), jobs: Promise<Offer[]>[] = [];
  if (twilioReady(c)) jobs.push(twilioOffers(c, country, type));
  if (clicksendReady(c) && type === 'mobile') jobs.push(clicksendOffers(c, country));
  if (!jobs.length) throw new HttpError(503, 'numbers_unavailable');
  const res = await Promise.allSettled(jobs);
  if (res.every(r => r.status === 'rejected')) { warn('comms.search_failed', { message: String((res[0] as PromiseRejectedResult).reason?.message) }); throw new HttpError(502, 'provider_unavailable'); }
  return res.flatMap(r => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => a.monthlyUnits - b.monthlyUnits);
}
const twilioHooks = () => ({ SmsUrl: `${SITE}/api/webhooks/twilio/inbound`, SmsMethod: 'POST' });
export async function buyNumber(uid: string, o: { country: string; type: NumType; key: string; requestId: string; maxUnits: number; autoRenew: boolean }) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(o.requestId)) throw new HttpError(400, 'invalid_request');
  const id = `${uid}_${o.requestId}`, ref = numRef(id);
  const prior = (await ref.get()).data(); if (prior) return { id, status: prior.status };
  const offer = (await searchNumbers(o.country, o.type)).find(x => x.key === o.key);   // disponibilité et prix relus au moment de l'achat
  if (!offer) throw new HttpError(409, 'number_unavailable');
  const total = offer.setupUnits + offer.monthlyUnits; if (total > o.maxUnits) throw new HttpError(409, 'price_changed');
  await reserve(uid, id, total, ref, { provider: offer.provider, number: offer.number, country: offer.country, type: offer.type, status: 'pending', inbound: offer.inbound, sms: offer.sms,
    monthlyUnits: offer.monthlyUnits, monthlyCost: offer.monthlyCost, costUnits: offer.setupCost + offer.monthlyCost, autoRenew: o.autoRenew === true });
  const c = await commsConfig();
  try {
    let sid = '';
    if (offer.provider === 'twilio') sid = String((await twilio(c).buy({ PhoneNumber: offer.number, FriendlyName: id.slice(0, 64), ...twilioHooks() })).sid ?? '');
    else await clicksend(c).buy(offer.number);
    await activate(id, sid); return { id, status: 'active' };
  } catch (e) {
    if (e instanceof ProviderError) { await finish(id, ref, false, { status: 'failed', error: e.code }); throw new HttpError(409, 'number_unavailable'); }
    warn('comms.buy_unknown', { id, message: (e as Error).message }); return { id, status: 'pending' };
  }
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
  const ref = numRef(id), n = (await ref.get()).data(); if (!n || n.merchantId !== uid || !['active', 'pastdue'].includes(n.status)) throw new HttpError(404, 'not_found');
  if (n.provider === 'twilio' && n.sid) await twilio(await commsConfig()).release(n.sid);
  else if (n.provider === 'clicksend') await alertAdmins('Numéro à résilier chez ClickSend', ['Résiliez ce numéro dans le tableau de bord ClickSend pour arrêter sa facturation.'], [['Numéro', n.number]]);
  await ref.set({ status: 'released', releasedAtMs: Date.now() }, { merge: true });
}
/** Passage du cron : achats incertains, échéances à venir, renouvellements, impayés puis résiliation après le délai de grâce. */
export async function sweepNumbers(now = Date.now()) {
  const out = { activated: 0, renewed: 0, released: 0 }, c = await commsConfig();
  const s = await db.collection('comms_numbers').where('status', 'in', ['pending', 'active', 'pastdue']).get();
  for (const d of s.docs) {
    const n = d.data();
    try {
      if (n.status === 'pending') {
        if (now - n.createdAtMs < 2 * 60_000) continue;
        const hit = n.provider === 'twilio' ? (await twilio(c).owned(n.number)).incoming_phone_numbers?.[0] : ((await clicksend(c).owned()).data?.data ?? []).find((x: any) => String(x.dedicated_number).replace('+', '') === n.number.slice(1));
        if (hit) { await activate(d.id, String(hit.sid ?? '')); out.activated++; }
        else if (now - n.createdAtMs > 3600_000) await finish(d.id, d.ref, false, { status: 'failed', error: 'not_purchased' });
        continue;
      }
      if (n.adminAssigned || !n.nextAt) continue;
      if (now < n.nextAt) { if (n.nextAt - now < 5 * 86_400_000 && !n.warnedAt) { await d.ref.set({ warnedAt: now }, { merge: true }); await notify(n.merchantId, 'Numéro bientôt à échéance', `Le numéro ${n.number} arrive à échéance. ${n.autoRenew ? 'Il sera renouvelé avec votre solde.' : 'Renouvelez-le depuis votre espace pour le garder.'}`); } continue; }
      if (n.autoRenew && await renew(n.merchantId, d.id)) { out.renewed++; continue; }
      if (n.status !== 'pastdue') { await d.ref.set({ status: 'pastdue' }, { merge: true }); await notify(n.merchantId, 'Numéro en retard de paiement', `Renouvelez le numéro ${n.number} sous ${c.graceDays} jours, sinon il sera résilié.`); }
      else if (now - n.nextAt > c.graceDays * 86_400_000) { await releaseNumber(n.merchantId, d.id); out.released++; await notify(n.merchantId, 'Numéro résilié', `Le numéro ${n.number} a été résilié faute de renouvellement.`); }
    } catch (e) { warn('comms.number_sweep_failed', { id: d.id, message: (e as Error).message }); }
  }
  return out;
}
