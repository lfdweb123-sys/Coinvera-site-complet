import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { alertAdmins } from '../admin-alert';
import { audit } from '../audit';
import { warn } from '../log';
import { WITHDRAW_MIN, withdrawFee } from './config';
import { caisseSettings } from './shop';
import { methodById, normalizePhone } from '../fiat/methods';
import { ngBanks, payoutMethodOf, resolveNgAccount, sendPayout, payoutMethods } from './payout';
import { shopRef, type Shop } from './shop';
import { postWallet } from './ledger';
import { fmtLocal } from '../fiat/quote';
// Retraits : le montant quitte le portefeuille tout de suite (réservé), puis l'administrateur le verse et le marque payé, ou le refuse (remboursement automatique du portefeuille).
// Sécurité : e-mail confirmé obligatoire ; un compte de retrait nouvellement saisi ou modifié ne peut servir que 24 h plus tard (un voleur de session ne peut pas rediriger les fonds).
export const PayoutZ = z.discriminatedUnion('type', [
  z.object({ type: z.literal('momo'), methodId: z.string().max(40), phone: z.string().trim().min(6).max(20) }),
  z.object({ type: z.literal('bank'), bankCode: z.string().trim().regex(/^\d{2,7}$/), accountNumber: z.string().trim().regex(/^\d{10}$/) }),
]);
export async function setPayout(shop: Shop, p: z.infer<typeof PayoutZ>) {
  let payout: Record<string, any>;
  if (p.type === 'momo') { const m = payoutMethodOf(shop.cc, p.methodId); if (!m) throw new HttpError(400, 'caisse_method'); const pm = methodById(m.id); const ph = pm ? normalizePhone(pm, p.phone) : null; if (!ph) throw new HttpError(400, 'invalid_phone'); payout = { type: 'momo', methodId: m.id, methodName: m.label, phone: ph }; }
  else { if (shop.cc !== 'NG') throw new HttpError(400, 'caisse_method'); const bank = (await ngBanks()).find(b => b.code === p.bankCode); if (!bank) throw new HttpError(400, 'invalid_bank'); const acc = await resolveNgAccount(p.bankCode, p.accountNumber); if (!acc.accountName) throw new HttpError(400, 'invalid_bank'); payout = { type: 'bank', bankCode: p.bankCode, bankName: bank.name, accountNumber: p.accountNumber, accountName: acc.accountName }; }   // le nom du titulaire vient de la banque : affiché pour confirmation
  await shopRef(shop.uid).update({ payout, payoutChangedAt: Date.now() }); return payout;
}
export async function requestWithdrawal(shop: Shop, amount: number) {
  if (!Number.isInteger(amount) || amount < WITHDRAW_MIN[shop.cur]) throw new HttpError(400, 'caisse_withdraw_min');
  const id = crypto.randomBytes(10).toString('base64url'); const fee = withdrawFee(amount, (await caisseSettings()).withdrawFeeBps), total = amount + fee;   // le marchand reçoit `amount` ; les frais du retrait sont déduits de son portefeuille
  await db.runTransaction(async tx => {
    const s = (await tx.get(shopRef(shop.uid))).data() as Shop; if (!s.payout) throw new HttpError(400, 'caisse_payout_missing');
    if (Date.now() - (s.payoutChangedAt ?? 0) < 24 * 3600_000) throw new HttpError(403, 'caisse_payout_locked');
    const pm = s.payout.type === 'momo' ? payoutMethodOf(s.cc, s.payout.methodId) : null; if (pm && amount < pm.min) throw new HttpError(400, 'caisse_withdraw_min'); if (pm?.max && amount > pm.max) throw new HttpError(400, 'amount_too_high');
    if ((s.balance ?? 0) < total) throw new HttpError(400, 'caisse_withdraw_balance');
    postWallet(tx, shop.uid, s.cur, s.balance, -total, `wd_${id}`, 'withdraw', { withdrawalId: id, fee });
    tx.create(db.doc(`caisse_withdrawals/${id}`), { shopId: shop.uid, shopName: s.name, email: s.email, cc: s.cc, cur: s.cur, amount, fee, total, payout: s.payout, status: 'pending', createdAt: Date.now() });
  });
  await alertAdmins('Caisse : retrait à traiter', [`${shop.name} demande un retrait de ${fmtLocal(amount)} ${shop.cur === 'XOF' ? 'FCFA' : 'NGN'}.`, 'Versez-le depuis l’administration (Caisse), puis marquez-le payé.'], [['Boutique', shop.name], ['Pays', shop.cc]]);
  await sendPayout(id).catch(e => warn('caisse.payout_send_failed', { id, message: (e as Error).message }));   // envoi automatique ; en cas de souci le retrait reste visible pour l'administrateur
  return id;
}
export const listWithdrawals = async (uid: string) => (await db.collection('caisse_withdrawals').where('shopId', '==', uid).limit(200).get()).docs.map(d => { const x = d.data(); return { id: d.id, amount: x.amount, fee: x.fee ?? 0, cur: x.cur, status: x.status, createdAt: x.createdAt, paidAt: x.paidAt ?? null, payout: x.payout, note: x.note ?? null }; }).sort((a, b) => b.createdAt - a.createdAt);
/** Décision de l'administrateur : payé (avec une référence facultative) ou refusé (le montant retourne au portefeuille). Chaque décision est journalisée. */
export async function resolveWithdrawal(adminUid: string, id: string, decision: 'paid' | 'reject', note?: string) {
  await db.runTransaction(async tx => {
    const r = db.doc(`caisse_withdrawals/${id}`), w = (await tx.get(r)).data(); if (!w) throw new HttpError(404, 'not_found'); if (!['pending', 'processing', 'review'].includes(w.status)) throw new HttpError(409, 'already_resolved');
    if (decision === 'paid') { tx.update(r, { status: 'paid', paidAt: Date.now(), note: note ?? null }); return; }
    const s = (await tx.get(shopRef(w.shopId))).data() as Shop; postWallet(tx, w.shopId, s.cur, s.balance ?? 0, w.total ?? w.amount, `wdr_${id}`, 'withdraw_refund', { withdrawalId: id });
    tx.update(r, { status: 'rejected', resolvedAt: Date.now(), note: note ?? null });
  });
  await audit(adminUid, 'caisse.withdrawal_' + decision, { id });
  const w = (await db.doc(`caisse_withdrawals/${id}`).get()).data()!; const { notifyShop } = await import('./push');
  await notifyShop(w.shopId, { title: decision === 'paid' ? 'Retrait envoyé' : 'Retrait refusé', body: decision === 'paid' ? `${fmtLocal(w.amount)} ont été envoyés sur votre compte de retrait.` : `Retrait refusé${note ? ' : ' + note : ''}. Le montant est revenu dans votre portefeuille.`, url: '/app/portefeuille', email: w.email });
}

export { payoutMethods };
