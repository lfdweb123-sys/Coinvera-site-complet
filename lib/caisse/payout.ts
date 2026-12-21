import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { warn, error } from '../log';
import { alertAdmins } from '../admin-alert';
import { feexCall, feexConfigured, shopId } from '../fiat/feexpay';
import { methodById, normalizePhone } from '../fiat/methods';
import { fmtLocal } from '../fiat/quote';
import { postWallet } from './ledger';
import { shopRef, type Shop } from './shop';
import { notifyShop } from './push';
// Retraits automatiques via l'API « Payout » de FeexPay (documentation fournie). Réponse immédiate : PENDING (parfois SUCCESSFUL pour B-MO) ; le statut final arrive par webhook signé.
// Les frais de payout sont débités du solde FeexPay du site : le marchand reçoit EXACTEMENT le montant demandé. Un retrait n'est envoyé qu'UNE fois (réservation atomique avant l'appel).
type PM = { id: string; label: string; path: string; network?: string; min: number; max?: number; names?: boolean };
const R = (m: PM) => m;
export const PAYOUT_METHODS: Record<string, PM[]> = {
  BJ: [R({ id: 'mtn', label: 'MTN Mobile Money', path: 'transfer/global', network: 'MTN', min: 50 }), R({ id: 'moov', label: 'Moov Money', path: 'transfer/global', network: 'MOOV', min: 50 }), R({ id: 'celtiis_bj', label: 'Celtiis Cash', path: 'celtiis_bj', network: 'CELTIIS BJ', min: 50 }), R({ id: 'bmo', label: 'B-MO', path: 'bmo', min: 10, max: 2_000_000, names: true })],
  CI: [R({ id: 'mtn_ci', label: 'MTN Mobile Money', path: 'mtn_ci', min: 100 }), R({ id: 'orange_ci', label: 'Orange Money', path: 'orange_ci', min: 100 }), R({ id: 'moov_ci', label: 'Moov Money', path: 'moov_ci', min: 100 }), R({ id: 'wave_ci', label: 'Wave', path: 'wave_ci', min: 100 }), R({ id: 'djamo_ci', label: 'Djamo', path: 'djamo_ci', min: 500, max: 500_000 })],
  TG: [R({ id: 'moov_tg', label: 'Moov Money', path: 'togo', network: 'MOOV TG', min: 100 }), R({ id: 'togocom_tg', label: 'Togocom (T-Money)', path: 'togo', network: 'TOGOCOM TG', min: 100 })],
  SN: [R({ id: 'orange_sn', label: 'Orange Money', path: 'orange_sn', min: 100 }), R({ id: 'free_sn', label: 'Free Money', path: 'free_sn', min: 100 }), R({ id: 'wave_sn', label: 'Wave', path: 'wave_sn', min: 100 })],
  CG: [R({ id: 'mtn_cg', label: 'MTN Mobile Money', path: 'mtn_cg', min: 100 })],
  BF: [R({ id: 'moov_bf', label: 'Moov Money', path: 'moov_bf', min: 100 })],   // Orange BF et Wave BF exigent un code OTP généré par le bénéficiaire : impossible pour un retrait différé
  NG: [],
};
export const payoutMethods = (cc: string) => PAYOUT_METHODS[cc] ?? [];
export const payoutMethodOf = (cc: string, id: string) => payoutMethods(cc).find(m => m.id === id);
const BASE = '/api/payouts/public/';
const NG_ROUTE = () => (process.env.FEEXPAY_NG_PAYOUT_ROUTE === 'pay_with_bank_ng' ? 'pay_with_bank_ng' : 'bank_transfer_ng');
export async function ngBanks(): Promise<{ code: string; name: string }[]> { const j = await feexCall(BASE + 'ng/banks'); return (Array.isArray(j?.banks) ? j.banks : []).filter((b: any) => b?.code && b?.name).map((b: any) => ({ code: String(b.code), name: String(b.name) })); }
/** Vérifie le compte bancaire nigérian et renvoie le nom du titulaire (affiché au marchand pour confirmation). */
export async function resolveNgAccount(bankCode: string, accountNumber: string) { const j = await feexCall(BASE + 'ng/resolve_account', { method: 'POST', body: JSON.stringify({ bank_code: bankCode, account_number: accountNumber }) }); return { bankName: String(j?.bank_name ?? ''), accountName: String(j?.account_name ?? '') }; }
const names = (n: string) => { const [f, ...r] = n.trim().replace(/[^\p{L} '-]/gu, '').split(/\s+/); return { first_name: (f || 'Client').slice(0, 30), last_name: (r.join(' ') || 'Caisse').slice(0, 30) }; };
const refund = async (id: string, status: 'rejected', note: string) => {
  const done = await db.runTransaction(async tx => { const r = db.doc(`caisse_withdrawals/${id}`), w = (await tx.get(r)).data(); if (!w || ['paid', 'rejected'].includes(w.status)) return false; const s = (await tx.get(shopRef(w.shopId))).data() as Shop;
    postWallet(tx, w.shopId, s.cur, s.balance ?? 0, w.total ?? w.amount, `wdr_${id}`, 'withdraw_refund', { withdrawalId: id }); tx.update(r, { status, resolvedAt: Date.now(), note }); return true; });
  if (done) { const w = (await db.doc(`caisse_withdrawals/${id}`).get()).data()!; await notifyShop(w.shopId, { title: 'Retrait refusé', body: `Retrait refusé : ${note}. Le montant est revenu dans votre portefeuille.`, url: '/app/portefeuille', email: w.email }); }
  return done;
};
const markPaid = async (id: string, via: string) => {
  const done = await db.runTransaction(async tx => { const r = db.doc(`caisse_withdrawals/${id}`), w = (await tx.get(r)).data(); if (!w || ['paid', 'rejected'].includes(w.status)) return false; tx.update(r, { status: 'paid', paidAt: Date.now(), via }); return true; });
  if (done) { const w = (await db.doc(`caisse_withdrawals/${id}`).get()).data()!; await notifyShop(w.shopId, { title: 'Retrait envoyé', body: `${fmtLocal(w.amount)} ${w.cur === 'XOF' ? 'FCFA' : 'NGN'} ont été envoyés sur votre compte de retrait.`, url: '/app/portefeuille', email: w.email }); }
  return done;
};
/** Envoie le retrait chez FeexPay (une seule fois). Sans configuration FeexPay, le retrait reste « pending » et l'administrateur le traite depuis l'onglet Caisse. */
export async function sendPayout(id: string): Promise<string> {
  if (!feexConfigured()) return 'pending';
  const claimed = await db.runTransaction(async tx => { const r = db.doc(`caisse_withdrawals/${id}`), w = (await tx.get(r)).data(); if (!w || w.status !== 'pending') return null; tx.update(r, { status: 'sending', sendingAt: Date.now() }); return w; });
  if (!claimed) return 'skipped'; const w = claimed;
  try {
    let path: string, body: Record<string, any>;
    if (w.payout.type === 'bank') { path = NG_ROUTE(); body = { shop: shopId(), amount: w.amount, bank_code: w.payout.bankCode, account_number: w.payout.accountNumber, motif: 'Retrait caisse', callback_info: id }; }
    else { const m = payoutMethodOf(w.cc, w.payout.methodId); if (!m) throw new HttpError(400, 'caisse_method'); path = m.path; body = { shop: shopId(), amount: w.amount, phoneNumber: m.id === 'bmo' ? w.payout.phone : w.payout.phone, motif: 'Retrait caisse', callback_info: id, ...(m.network ? { network: m.network } : {}), ...(m.names ? names(w.shopName ?? '') : {}) }; if (!/^\d+$/.test(String(body.phoneNumber))) throw new HttpError(400, 'invalid_phone'); }
    const j = await feexCall(BASE + path, { method: 'POST', body: JSON.stringify(body) }); const ref = String(j?.reference ?? ''); const st = String(j?.status ?? 'PENDING').toUpperCase();
    if (ref) { await db.doc(`caisse_payout_refs/${ref.replace(/\//g, '_')}`).set({ withdrawalId: id, at: Date.now() }); await db.doc(`caisse_withdrawals/${id}`).update({ reference: ref, providerStatus: st }); }
    if (st === 'SUCCESSFUL') { await markPaid(id, 'provider'); return 'paid'; }
    if (st === 'FAILED') { await refund(id, 'rejected', String(j?.message ?? 'refusé par l’opérateur').slice(0, 120)); return 'rejected'; }
    await db.doc(`caisse_withdrawals/${id}`).update({ status: 'processing' }); return 'processing';
  } catch (e) {
    const code = (e as HttpError).code, st = (e as HttpError).status;
    if (code === 'fiat_unavailable') { await db.doc(`caisse_withdrawals/${id}`).update({ status: 'pending', note: 'service de paiement indisponible : sera repris' }); return 'pending'; }   // configuration ou solde FeexPay : l'administrateur est déjà alerté
    if (st && st < 500 && st !== 429) { await refund(id, 'rejected', code === 'invalid_phone' ? 'numéro invalide' : 'refusé par l’opérateur'); return 'rejected'; }
    error('caisse.payout_uncertain', { id, code }); await db.doc(`caisse_withdrawals/${id}`).update({ status: 'review', note: 'réponse perdue : vérifier chez FeexPay avant de décider' });   // l'envoi a peut-être abouti : jamais de renvoi automatique
    await alertAdmins('Caisse : retrait à vérifier', ['La réponse de FeexPay a été perdue pendant un retrait. Vérifiez dans le tableau de bord FeexPay si le virement est parti, puis marquez-le payé ou refusez-le dans Caisse.'], [['Retrait', id]]).catch(() => {});
    return 'review';
  }
}
/** Webhook signé « payout » : statut final. Sans secret de webhook configuré, rien n'est accepté (le message ne serait pas authentique). */
export async function onPayoutWebhook(reference: string, status: string) {
  const r = (await db.doc(`caisse_payout_refs/${reference.replace(/\//g, '_')}`).get()).data(); if (!r?.withdrawalId) return false;
  const st = status.toUpperCase();
  if (st === 'SUCCESSFUL') await markPaid(r.withdrawalId, 'webhook'); else if (st === 'FAILED') await refund(r.withdrawalId, 'rejected', 'refusé par l’opérateur'); else warn('caisse.payout_webhook_ignored', { st });
  return true;
}
/** Reprise (tâche « paiements » existante) : retraits restés « pending » faute de service, et relecture obligatoire (API « Statut des payouts ») des retraits en cours. */
export async function pollPayouts() {
  let n = 0;
  for (const d of (await db.collection('caisse_withdrawals').where('status', '==', 'pending').limit(20).get()).docs) { if (Date.now() - (d.data().createdAt ?? 0) < 120_000) continue; try { await sendPayout(d.id); n++; } catch (e) { warn('caisse.payout_retry_failed', { id: d.id, message: (e as Error).message }); } }
  for (const d of (await db.collection('caisse_withdrawals').where('status', '==', 'sending').limit(20).get()).docs) { if (Date.now() - (d.data().sendingAt ?? 0) < 10 * 60_000) continue; await d.ref.update({ status: 'review', note: 'envoi interrompu : vérifier chez FeexPay avant de décider' }); await alertAdmins('Caisse : retrait à vérifier', ['Un retrait est resté bloqué pendant l’envoi. Vérifiez chez FeexPay s’il est parti, puis marquez-le payé ou refusez-le dans Caisse.'], [['Retrait', d.id]]).catch(() => {}); }
  const path = process.env.FEEXPAY_PAYOUT_STATUS_PATH ?? '/api/payouts/status/public/{reference}';   // documentation FeexPay « Statut des payouts » : vérification obligatoire après un payout PENDING
  if (path) for (const d of (await db.collection('caisse_withdrawals').where('status', '==', 'processing').limit(50).get()).docs) { const x = d.data(); if (!x.reference || Date.now() - (x.sendingAt ?? 0) < 5 * 60_000) continue;
    try { const j = await feexCall(path.replace('{reference}', encodeURIComponent(x.reference))); const st = String(j?.data?.status ?? j?.status ?? '').toUpperCase(); if (st === 'SUCCESSFUL' || st === 'FAILED') { await onPayoutWebhook(x.reference, st); n++; } } catch (e) { warn('caisse.payout_status_failed', { id: d.id, message: (e as Error).message }); } }
  return n;
}
export { methodById, normalizePhone };
