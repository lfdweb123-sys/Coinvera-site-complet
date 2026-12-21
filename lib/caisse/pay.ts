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
import { buildBody, history, initiate, statusOf, type Init } from '../fiat/feexpay';
import { methodById, needsPhone, normalizePhone, type Method } from '../fiat/methods';
import { PAY_VALID_MS, SUB_DAYS, WATCH_MS, caisseMethods, customerPays, planOf, type PlanId } from './config';
import { caisseSettings, shopRef, type Shop } from './shop';
import { postWallet } from './ledger';
import { notifyShop } from './push';
import { CAISSE_URL } from './url';
// Encaissements FeexPay de la caisse (collection caisse_pays) : 'order' = un client paie une commande ; 'sub' = le marchand paie son abonnement.
// Règle de sécurité identique au reste du site : un webhook n'est qu'un signal, on ne crédite qu'après relecture du statut chez FeexPay, et une seule fois (transaction + écriture comptable à identifiant fixe).
const pref = (id: string) => db.doc(`caisse_pays/${id}`);
const END = ['paid', 'failed', 'rejected', 'closed', 'review', 'unknown'];
export type PayIn = { kind: 'order' | 'sub'; shop: Shop; targetId: string; methodId: string; phone?: string; otp?: string; payerName: string; payerEmail?: string; amount: number; credit: number; meta?: Record<string, any> };
const nameParts = (n: string) => { const c = n.trim().replace(/[^\p{L} '-]/gu, ''); const [f, ...r] = c.split(/\s+/); return { firstName: (f || 'Client').slice(0, 30), lastName: (r.join(' ') || 'Caisse').slice(0, 30) }; };
export const payView = (id: string, o: Record<string, any>) => ({ id, status: o.status, kind: o.kind, amount: o.amount, cur: o.cur, label: o.cur === 'XOF' ? 'FCFA' : 'NGN', method: o.methodId, methodName: methodById(o.methodId)?.name ?? o.methodId, flow: methodById(o.methodId)?.flow ?? 'push', paymentUrl: o.paymentUrl ?? null, bank: o.bank ?? null, expiresAt: o.expiresAt, error: o.error ?? null });
export async function startPay(i: PayIn) {
  const m = caisseMethods(i.shop.cc).find(x => x.id === i.methodId); if (!m) throw new HttpError(400, 'caisse_method');
  if (i.amount < m.min) throw new HttpError(400, 'amount_too_low'); if (i.amount > m.max) throw new HttpError(400, 'amount_too_high');
  let phone: string | null = null; if (needsPhone(m)) { phone = normalizePhone(m, i.phone ?? ''); if (!phone) throw new HttpError(400, 'invalid_phone'); }
  if (m.flow === 'otp' && !/^\d{4,8}$/.test(i.otp ?? '')) throw new HttpError(400, 'otp_required');
  const open = (await db.collection('caisse_pays').where('targetId', '==', i.targetId).where('status', 'in', ['creating', 'awaiting']).get()).docs.filter(d => (d.data().expiresAt ?? 0) > Date.now()).length;
  if (open >= 3) throw new HttpError(429, 'caisse_too_many_pending');
  const id = db.collection('caisse_pays').doc().id, now = Date.now();
  const o: Record<string, any> = { kind: i.kind, shopId: i.shop.uid, targetId: i.targetId, methodId: m.id, cur: i.shop.cur, amount: i.amount, credit: i.credit, phone, payerName: i.payerName, status: 'creating', reference: null, createdAt: now, expiresAt: now + PAY_VALID_MS, ...(i.meta ?? {}) };
  await pref(id).set(o);
  const back = `${CAISSE_URL}/${i.kind === 'order' ? 'p/' + i.targetId : 'app/abonnement'}?pay=${id}`; const n = nameParts(i.payerName);
  let r: Init;
  try { r = await initiate(m, buildBody(m, { amount: i.amount, phone: phone ?? undefined, firstName: m.names ? n.firstName : undefined, lastName: m.names ? n.lastName : undefined, email: i.payerEmail, description: i.kind === 'sub' ? 'Caisse abonnement' : 'Caisse commande', callbackInfo: id, returnUrl: back, cancelUrl: back, otp: i.otp })); }
  catch (e) { const code = (e as HttpError).code ?? 'provider_unavailable'; await pref(id).update({ status: code === 'provider_unavailable' ? 'unknown' : 'failed', error: code === 'provider_unavailable' ? 'provider_timeout' : code }); throw e; }
  if (!r.reference) { await pref(id).update({ status: 'failed', error: 'provider_error' }); error('caisse.no_reference', { payId: id }); throw new HttpError(502, 'provider_error'); }
  if (r.status === 'FAILED') { await pref(id).update({ status: 'failed', error: 'payment_rejected' }); return payView(id, { ...o, status: 'failed', error: 'payment_rejected' }); }
  const patch: Record<string, any> = { reference: r.reference, status: 'awaiting' };
  if (m.flow === 'bank_transfer') { if (!r.bank || r.amountExpected == null || r.amountExpected < i.amount) { await pref(id).update({ status: 'failed', error: 'amount_mismatch', reference: r.reference }); throw new HttpError(502, 'provider_error'); } patch.bank = r.bank; patch.amount = r.amountExpected; }
  if (r.paymentUrl) patch.paymentUrl = r.paymentUrl;
  try { await db.doc(`caisse_refs/${r.reference.replace(/\//g, '_')}`).create({ payId: id, createdAt: now }); } catch { throw new HttpError(409, 'reference_conflict'); }
  await pref(id).update(patch);
  if (r.status === 'SUCCESSFUL') return checkPay(id, { force: true });
  return payView(id, { ...o, ...patch });
}
/** Relit le statut chez FeexPay et applique le résultat. `targetId` (facultatif) vérifie que l'appelant a bien le droit de voir ce paiement. */
export async function checkPay(id: string, opt: { force?: boolean; targetId?: string } = {}) {
  let o = (await pref(id).get()).data(); if (!o || (opt.targetId && o.targetId !== opt.targetId)) throw new HttpError(404, 'not_found');
  if (END.includes(o.status)) return payView(id, o);
  const now = Date.now();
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
  if (a.kind === 'order') await notifyShop(a.shopId, { title: 'Paiement reçu', body: `Commande n° ${a.orderNo} payée : ${fmtLocal(a.credit)} ${a.cur === 'XOF' ? 'FCFA' : 'NGN'} ajoutés à votre portefeuille.`, url: '/app/commandes', email: shop.email, name: shop.name });
  else await notifyShop(a.shopId, { title: 'Abonnement activé', body: `Formule ${planOf(a.plan)?.name} active jusqu’au ${new Date(a.until!).toLocaleDateString('fr-FR')}.`, url: '/app/abonnement', email: shop.email, name: shop.name });
  return true;
}
/** Signal du webhook FeexPay : on retrouve le paiement par sa référence puis on relit le statut à la source. Faux = référence inconnue de la caisse. */
export async function onCaisseWebhook(reference: string) {
  const r = (await db.doc(`caisse_refs/${reference.replace(/\//g, '_')}`).get()).data(); if (!r?.payId) return false; await checkPay(r.payId, { force: true }); return true;
}
/** Filet de sécurité (appelé par la tâche planifiée « paiements » existante) : relit les paiements en attente et rapproche ceux dont la création est restée sans réponse. */
export async function pollCaissePays() {
  let n = 0;
  for (const st of ['creating', 'awaiting', 'expired']) for (const d of (await db.collection('caisse_pays').where('status', '==', st).limit(100).get()).docs) { try { await checkPay(d.id); n++; } catch (e) { warn('caisse.poll_failed', { id: d.id, message: (e as Error).message }); } }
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
/** Prix de l'abonnement dans la monnaie de la boutique : le montant en dollars + frais de l'opérateur + coussin de change (jamais de perte pour le site). */
export async function planPrice(shop: Shop, planId: PlanId) {
  const plan = planOf(planId); if (!plan) throw new HttpError(400, 'invalid_request');
  const s = { ...FIAT_DEFAULTS, ...(await fiatSettings()), marginBps: 0, minGainUsd: 0 }; const rate = await liveRate(shop.cur);
  const local = quoteLocal(toUnits(plan.usd), rate, s, shop.cur); return { plan, local: Math.ceil(local / 10) * 10 };
}
export { customerPays, caisseSettings };
