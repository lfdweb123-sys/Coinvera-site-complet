import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { error, info, warn } from '../log';
import { toUnits } from '../money';
import { alertAdmins } from '../admin-alert';
import { sendMail } from '../brevo';
import { simpleEmail, greetName } from '../mail';
import { fiatSettings } from '../fiat/settings';
import { liveRate } from '../fiat/rates';
import { FIAT_DEFAULTS, fmtLocal, quoteLocal } from '../fiat/quote';
import { banks, bmoCancel, bmoConfirm, buildBody, history, initiate, initiateCard, statusOf, type Init } from '../fiat/feexpay';
import { methodView, needsPhone, normalizePhone, type Method } from '../fiat/methods';
import { grossUp, hasFeature, PAY_VALID_MS, SUB_DAYS, WATCH_MS, caisseMethodById, caisseMethods, customerPays, planOf, type PlanId } from './config';
import { caisseSettings, shopRef, type Shop } from './shop';
import { postWallet } from './ledger';
import { notifyShop } from './push';
import { CAISSE_URL } from './url';
import { createCollection, readCollection, type Read } from '../collect';
import { ONLINE, ONLINE_WATCH_MS, isOnline, onlineAvailable, onlineViews, quoteOnline, type Net, type OnlineId } from './online';
// Encaissements de la caisse (collection caisse_pays) : 'order' = un client paie une commande ; 'sub' = le marchand paie son abonnement.
// Moyens locaux : FeexPay. Carte et crypto de Coinvera (cv_card, cv_crypto) : mêmes prestataires que la page de paiement Coinvera (voir online.ts).
// Règle de sécurité identique au reste du site : un webhook n'est qu'un signal, on ne crédite qu'après relecture du statut chez FeexPay, et une seule fois (transaction + écriture comptable à identifiant fixe).
const pref = (id: string) => { if (!/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpError(404, 'not_found'); return db.doc(`caisse_pays/${id}`); };
const END = ['paid', 'failed', 'rejected', 'closed', 'review', 'unknown'];
const BMO_MS = 3 * 60_000;
export type PayIn = { kind: 'order' | 'sub'; shop: Shop; targetId: string; methodId: string; phone?: string; otp?: string; bankCode?: string; city?: string; zip?: string; payerName: string; payerEmail?: string; net: Net; credit: number; meta?: Record<string, any> };
/** Montant local à payer par un moyen FeexPay : ce que Coinvera doit recevoir, majoré des frais de ce moyen. Un abonnement (en dollars) inclut le coussin de change et s'arrondit à la dizaine. */
export async function localPrice(flow: string, net: Net, cur: Shop['cur'], st: Awaited<ReturnType<typeof caisseSettings>>) {
  const bps = flow === 'card' ? st.costs.cardFeexBps : st.feeBps;
  if ('local' in net) return grossUp(net.local, bps);
  const s = { ...FIAT_DEFAULTS, ...(await fiatSettings()), marginBps: 0, minGainUsd: 0, feeBps: bps };
  return Math.ceil(quoteLocal(toUnits(net.usd), await liveRate(cur), s, cur) / 10) * 10;
}
/** Tous les moyens proposés pour ce montant, chacun avec son prix. */
export async function priceViews(cc: string, cur: Shop['cur'], net: Net) {
  const st = await caisseSettings(); const out = [];
  for (const m of caisseMethods(cc)) { let pay: number; try { pay = await localPrice(m.flow, net, cur, st); } catch { continue; } if (pay >= m.min && pay <= m.max) out.push({ ...methodView(m), pay }); }
  return [...out, ...(await onlineViews(net, cur, st))];
}
const nameParts = (n: string) => { const c = n.trim().replace(/[^\p{L} '-]/gu, ''); const [f, ...r] = c.split(/\s+/); return { firstName: (f || 'Client').slice(0, 30), lastName: (r.join(' ') || 'Caisse').slice(0, 30) }; };
export const payView = (id: string, o: Record<string, any>) => ({ id, status: o.status, kind: o.kind, amount: o.amount, cur: o.cur, label: o.cur === 'XOF' ? 'FCFA' : 'NGN', method: o.methodId, methodName: isOnline(o.methodId) ? ONLINE[o.methodId].name : caisseMethodById(o.cc ?? '', o.methodId)?.name ?? o.methodId, flow: isOnline(o.methodId) ? 'online' : caisseMethodById(o.cc ?? '', o.methodId)?.flow ?? 'push', usd: o.usd ?? null, paymentUrl: o.paymentUrl ?? null, bank: o.bank ?? null, expiresAt: o.expiresAt, error: o.error ?? null });
/** Corps de la requête FeexPay, reconstruit à partir du paiement enregistré (utile pour la 2e étape Coris). */
function payBody(m: Method, id: string, o: Record<string, any>, back: string, otp?: string) {
  const n = nameParts(o.payerName ?? '');
  return buildBody(m, { amount: o.amount, phone: o.phone ?? undefined, firstName: m.names || m.flow === 'bmo' ? n.firstName : undefined, lastName: m.names || m.flow === 'bmo' ? n.lastName : undefined, email: o.payerEmail ?? undefined, description: o.kind === 'sub' ? 'Caisse abonnement' : 'Caisse commande', callbackInfo: id, returnUrl: back, cancelUrl: back, otp, bankCode: o.bankCode ?? undefined });
}
const backOf = (o: Record<string, any>, id: string) => `${CAISSE_URL}/${o.kind === 'order' ? 'p/' + o.targetId : 'app/abonnement'}?pay=${id}`;
export async function startPay(i: PayIn) {
  if (i.kind === 'order' && i.shop.status !== 'active') throw new HttpError(409, 'caisse_shop_closed');
  if (isOnline(i.methodId)) return startOnline(i, i.methodId);
  const m = caisseMethods(i.shop.cc).find(x => x.id === i.methodId); if (!m) throw new HttpError(400, 'caisse_method');
  const amount = await localPrice(m.flow, i.net, i.shop.cur, await caisseSettings());   // recalculé ici : jamais fourni par le navigateur
  if (amount < m.min) throw new HttpError(400, 'amount_too_low'); if (amount > m.max) throw new HttpError(400, 'amount_too_high');
  let phone: string | null = null; if (needsPhone(m)) { phone = normalizePhone(m, i.phone ?? ''); if (!phone) throw new HttpError(400, 'invalid_phone'); }
  if (m.flow === 'otp' && !/^\d{4,8}$/.test(i.otp ?? '')) throw new HttpError(400, 'otp_required');
  if (m.flow === 'bank_redirect' && !(await banks()).some(b => b.code === i.bankCode)) throw new HttpError(400, 'invalid_bank');
  const city = (i.city ?? '').trim().slice(0, 60), zip = (i.zip ?? '').trim().slice(0, 12);
  if (m.flow === 'card') { if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(i.payerEmail ?? '')) throw new HttpError(400, 'caisse_card_info'); if (!city || !zip) throw new HttpError(400, 'caisse_card_info'); }
  const open = (await db.collection('caisse_pays').where('targetId', '==', i.targetId).where('status', 'in', ['creating', 'awaiting']).get()).docs.filter(d => (d.data().expiresAt ?? 0) > Date.now()).length;
  if (open >= 3) throw new HttpError(429, 'caisse_too_many_pending');
  const id = db.collection('caisse_pays').doc().id, now = Date.now();
  const o: Record<string, any> = { kind: i.kind, shopId: i.shop.uid, targetId: i.targetId, methodId: m.id, cc: i.shop.cc, cur: i.shop.cur, amount, credit: i.credit, phone, payerName: i.payerName, payerEmail: i.payerEmail ?? null, bankCode: i.bankCode ?? null, status: 'creating', reference: null, createdAt: now, expiresAt: now + (m.flow === 'bmo' ? BMO_MS : PAY_VALID_MS), ...(i.meta ?? {}) };
  await pref(id).set(o);
  const back = `${CAISSE_URL}/${i.kind === 'order' ? 'p/' + i.targetId : 'app/abonnement'}?pay=${id}`; const n = nameParts(i.payerName);
  let r: Init;
  try { r = m.flow === 'card' ? await initiateCard({ amount, firstName: n.firstName, lastName: n.lastName, email: i.payerEmail!, phone: phone!, city, zip, country: i.shop.cc, description: i.kind === 'sub' ? 'Caisse abonnement' : 'Caisse commande', callbackInfo: id }) : await initiate(m, payBody(m, id, o, back, i.otp)); }
  catch (e) { const code = (e as HttpError).code ?? 'provider_unavailable'; await pref(id).update({ status: code === 'provider_unavailable' ? 'unknown' : 'failed', error: code === 'provider_unavailable' ? 'provider_timeout' : code }); throw e; }
  if (!r.reference) { await pref(id).update({ status: 'failed', error: 'provider_error' }); error('caisse.no_reference', { payId: id }); throw new HttpError(502, 'provider_error'); }
  if (r.status === 'FAILED') { await pref(id).update({ status: 'failed', error: 'payment_rejected' }); return payView(id, { ...o, status: 'failed', error: 'payment_rejected' }); }
  const otpStage = (m.flow === 'coris' || m.flow === 'bmo') && r.status !== 'SUCCESSFUL';
  const patch: Record<string, any> = { reference: r.reference, status: otpStage ? 'otp' : 'awaiting' };
  if (m.flow === 'bank_transfer') { if (!r.bank || r.amountExpected == null || r.amountExpected < amount) { await pref(id).update({ status: 'failed', error: 'amount_mismatch', reference: r.reference }); throw new HttpError(502, 'provider_error'); } patch.bank = r.bank; patch.amount = r.amountExpected; }
  if (r.paymentUrl) patch.paymentUrl = r.paymentUrl;
  try { await db.doc(`caisse_refs/${r.reference.replace(/\//g, '_')}`).create({ payId: id, createdAt: now }); } catch { throw new HttpError(409, 'reference_conflict'); }
  await pref(id).update(patch);
  if (r.status === 'SUCCESSFUL' && m.flow !== 'bmo') return checkPay(id, { force: true });
  return payView(id, { ...o, ...patch });
}
const openPays = async (targetId: string) => (await db.collection('caisse_pays').where('targetId', '==', targetId).where('status', 'in', ['creating', 'awaiting']).get()).docs.filter(d => (d.data().expiresAt ?? 0) > Date.now()).length;
/** Carte ou crypto de Coinvera : facture en dollars créée chez le prestataire ; le client paie sur sa page sécurisée. */
async function startOnline(i: PayIn, methodId: OnlineId) {
  const { usd, amount, minNetUsd } = await quoteOnline(methodId, i.net, i.shop.cur, await caisseSettings());
  if (!onlineAvailable(methodId, usd)) throw new HttpError(400, 'caisse_method');
  if (await openPays(i.targetId) >= 3) throw new HttpError(429, 'caisse_too_many_pending');
  const id = db.collection('caisse_pays').doc().id, now = Date.now();
  const o: Record<string, any> = { kind: i.kind, shopId: i.shop.uid, targetId: i.targetId, methodId, cc: i.shop.cc, cur: i.shop.cur, amount, credit: i.credit, usd, minNetUsd, phone: null, payerName: i.payerName, payerEmail: i.payerEmail ?? null, status: 'creating', reference: null, createdAt: now, expiresAt: now + PAY_VALID_MS, ...(i.meta ?? {}) };
  await pref(id).set(o);
  let ch: { id: string; checkoutUrl: string };
  try {
    ch = await createCollection('live', { txId: id, amount: usd, title: i.kind === 'sub' ? 'Caisse abonnement' : `Commande ${i.shop.name}`, customerEmail: i.payerEmail, method: ONLINE[methodId].kind });
    if (!ch.id || ch.id === 'undefined' || !/^https:\/\//i.test(ch.checkoutUrl ?? '')) throw new Error('bad_charge');
    await db.doc(`caisse_refs/${ch.id.replace(/\//g, '_')}`).create({ payId: id, createdAt: now });
  } catch (e) { error('caisse.online_create_failed', { payId: id, methodId, message: (e as Error).message }); await pref(id).update({ status: 'failed', error: 'provider_error' }); throw new HttpError(502, 'provider_error'); }
  const patch = { reference: ch.id, paymentUrl: ch.checkoutUrl, status: 'awaiting' };
  await pref(id).update(patch);
  return payView(id, { ...o, ...patch });
}
/** Relit l'état chez le prestataire : crédit seulement si le montant en dollars est reçu en entier. */
async function checkOnline(id: string, o: Record<string, any>, force: boolean) {
  const now = Date.now();
  if (o.status === 'creating') { if (now - o.createdAt > 120_000) { await pref(id).update({ status: 'failed', error: 'provider_timeout' }); return payView(id, { ...o, status: 'failed', error: 'provider_timeout' }); } return payView(id, o); }
  // Interrogations espacées (limite du prestataire : 60 par minute) : les webhooks font l'essentiel.
  if (!force && now - (o.checkedAt ?? 0) < (o.status === 'expired' ? 3600_000 : 15_000)) return payView(id, o);
  await pref(id).update({ checkedAt: now });
  let ch: Read; try { ch = await readCollection('live', o.reference, id); } catch (e) { warn('caisse.status_failed', { payId: id, message: (e as Error).message }); return payView(id, o); }
  if (ch.status === 'paid') {
    const got = Number(ch.amount);
    if (!(got + 0.005 >= o.usd)) { await pref(id).update({ status: 'review', reviewReason: `reçu ${got} $ au lieu de ${o.usd} $` }); await alertAdmins('Caisse : paiement à examiner', ['Le montant reçu en dollars est inférieur à celui demandé : aucun crédit n’a été fait.'], [['Paiement', id], ['Reçu', `${got} $`], ['Demandé', `${o.usd} $`]]); return payView(id, { ...o, status: 'review' }); }
    const fee = Number(ch.fee) || 0; await pref(id).update({ providerFeeUsd: fee });
    if (got - fee < (o.minNetUsd ?? 0) - 0.005) await alertAdmins('Caisse : frais du prestataire sous-estimés', ['Le prestataire a prélevé plus que prévu sur ce paiement : votre bénéfice de 1 % n’est pas garanti. Augmentez le coût de ce moyen dans Administration, Caisse.'], [['Paiement', id], ['Reçu après frais', `${(got - fee).toFixed(2)} $`], ['Attendu au moins', `${Number(o.minNetUsd).toFixed(2)} $`]]).catch(() => {});
    await creditPay(id); return payView(id, (await pref(id).get()).data()!);
  }
  if (o.status === 'awaiting' && o.expiresAt < now) { await pref(id).update({ status: 'expired' }); o = { ...o, status: 'expired' }; }
  if (o.status === 'expired' && o.createdAt + ONLINE_WATCH_MS < now) { await pref(id).update({ status: 'closed' }); o = { ...o, status: 'closed' }; }
  return payView(id, o);
}
/** Relit le statut chez FeexPay et applique le résultat. `targetId` (facultatif) vérifie que l'appelant a bien le droit de voir ce paiement. */
export async function checkPay(id: string, opt: { force?: boolean; targetId?: string } = {}) {
  let o = (await pref(id).get()).data(); if (!o || (opt.targetId && o.targetId !== opt.targetId)) throw new HttpError(404, 'not_found');
  if (END.includes(o.status)) return payView(id, o);
  if (isOnline(o.methodId)) return checkOnline(id, o, !!opt.force);
  const now = Date.now();
  if (o.status === 'otp') { if (o.expiresAt < now) { if (o.methodId === 'bmo' && o.reference) await bmoCancel(o.reference).catch(() => {}); await pref(id).update({ status: 'expired' }); return payView(id, { ...o, status: 'expired' }); } return payView(id, o); }
  if (o.status === 'creating') { if (now - o.createdAt > 120_000) { await pref(id).update({ status: 'unknown', error: 'provider_timeout' }); return payView(id, { ...o, status: 'unknown', error: 'provider_timeout' }); } return payView(id, o); }
  if (!opt.force && now - (o.checkedAt ?? 0) < 4000) return payView(id, o);
  await pref(id).update({ checkedAt: now });
  let st; try { st = await statusOf(o.reference); } catch (e) { warn('caisse.status_failed', { payId: id, message: (e as Error).message }); return payView(id, o); }
  if (st.reference && st.reference !== o.reference) { error('caisse.reference_mismatch', { payId: id }); return payView(id, o); }
  if (st.status === 'SUCCESSFUL') {
    if (st.amount != null && st.amount < o.amount) { await pref(id).update({ status: 'review', reviewReason: `montant annoncé ${st.amount} < ${o.amount}` }); await alertAdmins('Caisse : paiement à examiner', ['FeexPay annonce un montant inférieur à celui demandé : aucun crédit n’a été fait.'], [['Paiement', id], ['Annoncé', String(st.amount)], ['Demandé', String(o.amount)]]); return payView(id, { ...o, status: 'review' }); }
    await creditPay(id); return payView(id, (await pref(id).get()).data()!);
  }
  if (st.status === 'FAILED') { await pref(id).update({ status: 'failed', error: 'payment_failed' }); return payView(id, { ...o, status: 'failed', error: 'payment_failed' }); }
  if (o.status === 'awaiting' && o.expiresAt < now) { await pref(id).update({ status: 'expired' }); o = { ...o, status: 'expired' }; }
  if (o.status === 'expired' && o.createdAt + WATCH_MS < now) { await pref(id).update({ status: 'closed' }); o = { ...o, status: 'closed' }; }   // un paiement tardif reste crédité pendant 24 h
  return payView(id, o);
}
/** 2e étape Coris / B-MO : le client saisit le code reçu par SMS. `targetId` (public) ou `shopId` (marchand) vérifie que l'appelant a le droit d'agir sur ce paiement. */
export async function confirmOtpPay(id: string, otp: string, who: { targetId?: string; shopId?: string }) {
  if (!/^\d{3,8}$/.test(otp)) throw new HttpError(400, 'invalid_otp');
  const o = (await pref(id).get()).data(); if (!o || (who.targetId && o.targetId !== who.targetId) || (who.shopId && o.shopId !== who.shopId)) throw new HttpError(404, 'not_found');
  const m = caisseMethodById(o.cc ?? '', o.methodId); if (!m || o.status !== 'otp') throw new HttpError(409, 'not_awaiting_code');
  if (o.expiresAt < Date.now()) { if (m.flow === 'bmo' && o.reference) await bmoCancel(o.reference).catch(() => {}); await pref(id).update({ status: 'expired' }); throw new HttpError(409, 'expired'); }
  if ((o.otpTries ?? 0) >= 3) { await pref(id).update({ status: 'failed', error: 'too_many_attempts' }); throw new HttpError(429, 'too_many_attempts'); }
  await pref(id).update({ otpTries: (o.otpTries ?? 0) + 1 });
  if (m.flow === 'bmo') {
    const r = await bmoConfirm(o.reference, otp);
    if (r.status === 'SUCCESSFUL') { await creditPay(id); return payView(id, (await pref(id).get()).data()!); }   // B-MO n'envoie pas de webhook : la réponse de confirmation, reçue directement de FeexPay, fait foi
    if (r.status === 'FAILED') { await pref(id).update({ status: 'failed', error: 'invalid_otp' }); throw new HttpError(400, 'invalid_otp'); }
    await pref(id).update({ status: 'awaiting', expiresAt: Date.now() + PAY_VALID_MS }); return payView(id, (await pref(id).get()).data()!);
  }
  if (m.flow === 'coris') {
    const r = await initiate(m, payBody(m, id, o, backOf(o, id), otp)); const ref = r.reference ?? o.reference; if (!ref) throw new HttpError(502, 'provider_error');
    if (ref !== o.reference) { try { await db.doc(`caisse_refs/${ref.replace(/\//g, '_')}`).create({ payId: id, createdAt: Date.now() }); } catch { throw new HttpError(409, 'reference_conflict'); } }
    if (r.status === 'FAILED') { await pref(id).update({ status: 'failed', error: 'invalid_otp', reference: ref }); throw new HttpError(400, 'invalid_otp'); }
    await pref(id).update({ status: 'awaiting', reference: ref, expiresAt: Date.now() + PAY_VALID_MS }); return checkPay(id, { force: true });
  }
  throw new HttpError(409, 'not_awaiting_code');
}
/** Crédit unique : commande payée + portefeuille crédité du total exact, ou abonnement activé. */
export async function creditPay(id: string): Promise<boolean> {
  type After = { kind: string; shopId: string; amount: number; credit: number; targetId: string; plan?: string; until?: number; orderNo?: number; cur: string; dup?: boolean };
  const hold: { v: After | null } = { v: null };
  await db.runTransaction(async tx => {
    const p = (await tx.get(pref(id))).data(); if (!p || ['paid', 'failed', 'rejected', 'review'].includes(p.status)) return;
    const sref = shopRef(p.shopId), s = (await tx.get(sref)).data() as Shop | undefined; if (!s) throw new Error('shop_missing');
    if (p.kind === 'order') {
      const oref = db.doc(`caisse_orders/${p.targetId}`), o = (await tx.get(oref)).data(); if (!o) throw new Error('order_missing');
      if (o.status === 'paid') { tx.update(pref(id), { status: 'review', reviewReason: 'commande déjà payée par un autre paiement' }); hold.v = { kind: 'dup', shopId: p.shopId, amount: p.amount, credit: 0, targetId: p.targetId, cur: p.cur, dup: true }; return; }
      postWallet(tx, p.shopId, s.cur, s.balance ?? 0, p.credit, `pay_${id}`, 'order_paid', { orderId: p.targetId, payId: id, orderNo: o.no });
      tx.update(oref, { status: 'paid', paidAt: Date.now(), paidBy: id }); tx.update(pref(id), { status: 'paid', paidAt: Date.now() });
      hold.v = { kind: 'order', shopId: p.shopId, amount: p.amount, credit: p.credit, targetId: p.targetId, orderNo: o.no, cur: p.cur };
    } else {
      const plan = planOf(p.plan); if (!plan) throw new Error('plan_missing'); const base = Math.max(Date.now(), s.subUntil ?? 0), until = base + SUB_DAYS * 86400_000;
      tx.update(sref, { plan: plan.id, subUntil: until, subReminded: 0 }); tx.create(db.doc(`caisse_ledger/pay_${id}`), { shopId: p.shopId, kind: 'subscription', delta: 0, cur: p.cur, at: Date.now(), plan: plan.id, paid: p.amount, payId: id });
      tx.update(pref(id), { status: 'paid', paidAt: Date.now() }); hold.v = { kind: 'sub', shopId: p.shopId, amount: p.amount, credit: 0, targetId: p.targetId, plan: plan.id, until, cur: p.cur };
    }
  });
  const a = hold.v; if (!a) return false;
  const shop = (await shopRef(a.shopId).get()).data() as Shop;
  if (a.dup) { await alertAdmins('Caisse : double paiement d’une commande', ['Un client a payé deux fois la même commande : le second paiement n’a pas été crédité et doit être remboursé.'], [['Paiement', id], ['Commande', a.targetId]]); return true; }
  info('caisse.credited', { payId: id, kind: a.kind, shopId: a.shopId, amount: a.amount });
  if (a.kind === 'order' && hasFeature(shop.plan, 'receipts')) await receipt(a.targetId, shop).catch(e => warn('caisse.receipt_failed', { id: a.targetId, message: (e as Error).message }));   // formule Business : confirmation e-mail au client, uniquement après un vrai paiement
  if (a.kind === 'order') await notifyShop(a.shopId, { title: 'Paiement reçu', body: `Commande n° ${a.orderNo} payée : ${fmtLocal(a.credit)} ${a.cur === 'XOF' ? 'FCFA' : 'NGN'} ajoutés à votre portefeuille.`, url: '/app/commandes', email: shop.email, name: shop.name });
  else await notifyShop(a.shopId, { title: 'Abonnement activé', body: `Formule ${planOf(a.plan)?.name} active jusqu’au ${new Date(a.until!).toLocaleDateString('fr-FR')}.`, url: '/app/abonnement', email: shop.email, name: shop.name });
  return true;
}
async function receipt(orderId: string, shop: Shop) {
  const o = (await db.doc(`caisse_orders/${orderId}`).get()).data(); if (!o || o.status !== 'paid' || !o.customer?.email || !process.env.BREVO_API_KEY || !process.env.SUPPORT_EMAIL) return;
  await sendMail(o.customer.email, `Paiement confirmé : ${shop.name}`, simpleEmail({ caisse: true, title: `Paiement confirmé : ${fmtLocal(o.total)} ${shop.cur === 'XOF' ? 'FCFA' : 'NGN'}`, highlight: `${fmtLocal(o.total)} ${shop.cur === 'XOF' ? 'FCFA' : 'NGN'}`, name: greetName(o.customer.name, o.customer.email), paragraphs: [`${shop.name} a bien reçu votre paiement. Merci !`], rows: [['Boutique', shop.name], ['Commande', `n° ${o.no}`], ['Articles', (o.items ?? []).map((i: any) => `${i.qty} × ${i.name}`).join(', ').slice(0, 300)]] }));
}
/** Signal du webhook FeexPay : on retrouve le paiement par sa référence puis on relit le statut à la source. Faux = référence inconnue de la caisse. */
export async function onCaisseWebhook(reference: string) {
  const r = (await db.doc(`caisse_refs/${reference.replace(/\//g, '_')}`).get()).data(); if (!r?.payId) return false; await checkPay(r.payId, { force: true }); return true;
}
/** Filet de sécurité (appelé par la tâche planifiée « paiements » existante) : relit les paiements en attente et rapproche ceux dont la création est restée sans réponse. */
export async function pollCaissePays() {
  let n = 0;
  for (const st of ['creating', 'awaiting', 'expired', 'otp']) for (const d of (await db.collection('caisse_pays').where('status', '==', st).limit(100).get()).docs) { try { await checkPay(d.id); n++; } catch (e) { warn('caisse.poll_failed', { id: d.id, message: (e as Error).message }); } }
  const unknown = (await db.collection('caisse_pays').where('status', '==', 'unknown').limit(100).get()).docs;
  if (unknown.length) {
    try { const day = (t: number) => new Date(t).toISOString().slice(0, 10); const rows = await history(day(Date.now() - 2 * 86400_000), day(Date.now() + 86400_000), 'SUCCESSFUL');
      for (const d of unknown) { const o = d.data(); if (Date.now() - o.createdAt > WATCH_MS) { await d.ref.update({ status: 'failed', error: 'provider_timeout' }); continue; }
        const hit = rows.find(r => r.callbackId === d.id && (r.amount == null || r.amount >= o.amount)); if (!hit) continue;
        try { await db.doc(`caisse_refs/${hit.reference.replace(/\//g, '_')}`).create({ payId: d.id, createdAt: Date.now() }); await d.ref.update({ reference: hit.reference, status: 'awaiting', error: null }); await checkPay(d.id, { force: true }); } catch (e) { warn('caisse.reconcile_failed', { id: d.id, message: (e as Error).message }); } }
    } catch (e) { warn('caisse.history_failed', { message: (e as Error).message }); }
  }
  return n;
}
/** Prix de l'abonnement dans la monnaie de la boutique (mobile money) : le montant en dollars + frais de l'opérateur + coussin de change (jamais de perte pour le site). */
export async function planPrice(shop: Shop, planId: PlanId) {
  const plan = planOf(planId); if (!plan) throw new HttpError(400, 'invalid_request');
  return { plan, local: await localPrice('push', { usd: plan.usd }, shop.cur, await caisseSettings()) };
}
export { customerPays, caisseSettings };
