import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { fromUnits } from '../money';
import { notify, merchantLabel } from '../audit';
import { alertAdmins } from '../admin-alert';
import { info, warn, error } from '../log';
import { feexCall, feexConfigured, shopId } from '../fiat/feexpay';
import { methodById, normalizePhone } from '../fiat/methods';
import { payoutRate } from '../fiat/rates';
import { fmtLocal } from '../fiat/quote';
import { PAYOUT_METHODS, payoutMethodOf } from '../caisse/payout';
import { receiptMomo } from '../receipt-events';
import { momoQuote, sanitizeMomo, type MomoSettings } from './quote';
// Retraits mobile money du solde Coinvera, via l'API « Payout » de FeexPay. Collection momo_withdrawals (séparée des retraits crypto).
// Le montant est réservé AVANT tout envoi ; un retrait n'est envoyé qu'UNE fois ; réponse perdue = « à vérifier », jamais de renvoi ni de remboursement automatique.
// Statuts : queued (envoi automatique à faire), pending_admin (à valider), sending, processing, completed, failed, needs_review.
const ref = (id: string) => db.doc(`momo_withdrawals/${id}`);
const refKey = (r: string) => db.doc(`momo_refs/${r.replace(/\//g, '_')}`);
export async function momoSettings(): Promise<MomoSettings> {
  try { return sanitizeMomo((await db.doc('fiat_settings/payout').get()).data()); } catch { return { ...sanitizeMomo(undefined), enabled: false }; }
}
/** Pays et opérateurs disponibles pour un retrait (le Nigéria n'a pas de mobile money en retrait). */
export const momoMethods = () => Object.entries(PAYOUT_METHODS).flatMap(([cc, list]) => list.map(m => { const x = methodById(m.id); return { id: m.id, cc, country: x?.country ?? cc, name: m.label, dial: x?.dial ?? '', min: m.min, max: m.max ?? null }; }));
const methodOf = (id: string) => momoMethods().find(m => m.id === id);
export async function quoteMomo(methodId: string, amountUnits: number) {
  const s = await momoSettings(); if (!s.enabled) throw new HttpError(503, 'momo_disabled');
  const m = methodOf(methodId); if (!m) throw new HttpError(400, 'invalid_method');
  if (!(amountUnits >= s.minUsd * 1e6 && amountUnits <= s.maxUsd * 1e6)) throw new HttpError(400, 'amount_out_of_limits');
  const rate = await payoutRate('XOF'); const q = momoQuote(amountUnits, rate, s);
  if (q.local < m.min) throw new HttpError(400, 'amount_too_low'); if (m.max && q.local > m.max) throw new HttpError(400, 'amount_too_high');
  return { s, m, rate, ...q };
}

type U = { uid: string };
export async function requestMomo(u: U, i: { methodId: string; phone: string; amountUnits: number; requestId: string; minLocal: number; auto?: boolean }) {
  const id = 'mm_' + crypto.createHash('sha256').update(`${u.uid}|${i.requestId}`).digest('hex').slice(0, 32);
  const before = (await ref(id).get()).data();
  if (before) { if (before.status === 'failed') throw new HttpError(409, 'momo_already_failed'); return { id, status: String(before.status) }; }
  const q = await quoteMomo(i.methodId, i.amountUnits);
  if (q.local < i.minLocal) throw new HttpError(409, 'price_changed');   // le taux a bougé : l'utilisateur revoit le montant avant de confirmer
  const pm = methodById(q.m.id); const phone = pm ? normalizePhone(pm, i.phone) : null; if (!phone) throw new HttpError(400, 'invalid_phone');
  const status = q.s.mode === 'auto' && feexConfigured() ? 'queued' : 'pending_admin';
  await db.runTransaction(async tx => {
    if ((await tx.get(ref(id))).exists) return;
    const bal = await readBal(tx, u.uid); const a = i.amountUnits;
    if (bal.available < a) throw new HttpError(400, 'insufficient_balance');
    postEntry(tx, `mm_reserve_${id}`, u.uid, 'withdrawal_reserved', [{ account: `merchant:${u.uid}:available`, dir: 'debit', amount: a }, { account: `merchant:${u.uid}:reserved`, dir: 'credit', amount: a }]);
    writeBal(tx, u.uid, { ...bal, available: bal.available - a, reserved: bal.reserved + a });
    tx.create(ref(id), { merchantId: u.uid, methodId: q.m.id, methodName: q.m.name, cc: q.m.cc, country: q.m.country, phone, amountUnits: a, feeUnits: q.feeUnits, local: q.local, rate: q.rate, label: 'FCFA', status, mode: q.s.mode, auto: !!i.auto, reference: null, createdAt: new Date(), createdMs: Date.now() });
  });
  info('momo.requested', { id, merchantId: u.uid, amountUnits: i.amountUnits, local: q.local, status });
  if (status === 'pending_admin') void merchantLabel(u.uid).catch(() => u.uid).then(who => alertAdmins('Retrait mobile money à valider', ['Un utilisateur demande un retrait mobile money. Traitez-le dans Admin > Retraits.'], [['Utilisateur', who || u.uid], ['Opérateur', `${q.m.name} (${q.m.country})`], ['Numéro', phone], ['À envoyer', `${fmtLocal(q.local)} FCFA`], ['Montant débité', `${fromUnits(i.amountUnits)} $`], ['Retrait', id]])).catch(() => {});
  else await sendMomo(id).catch(e => warn('momo.send_failed', { id, message: (e as Error).message }));
  return { id, status: String((await ref(id).get()).data()?.status ?? status) };
}

/** Règle un retrait une seule fois : succès = le réservé sort (commission à la plateforme) ; échec = le réservé revient sur le solde disponible. */
export async function finishMomo(id: string, ok: boolean, from: string[], extra: Record<string, any> = {}, reason?: string) {
  const w = await db.runTransaction(async tx => {
    const x = (await tx.get(ref(id))).data(); if (!x || !from.includes(x.status)) return null;
    const bal = await readBal(tx, x.merchantId); const a = x.amountUnits as number, fee = (x.feeUnits ?? 0) as number, uid = x.merchantId as string;
    if (ok) {
      postEntry(tx, `mm_done_${id}`, uid, 'withdrawal_completed', [{ account: `merchant:${uid}:reserved`, dir: 'debit', amount: a }, { account: 'central:funds', dir: 'credit', amount: a - fee }, ...(fee ? [{ account: 'platform:revenue', dir: 'credit' as const, amount: fee }] : [])]);
      writeBal(tx, uid, { ...bal, reserved: bal.reserved - a, totalWithdrawn: bal.totalWithdrawn + a });
    } else {
      postEntry(tx, `mm_release_${id}`, uid, 'withdrawal_released', [{ account: `merchant:${uid}:reserved`, dir: 'debit', amount: a }, { account: `merchant:${uid}:available`, dir: 'credit', amount: a }]);
      writeBal(tx, uid, { ...bal, reserved: bal.reserved - a, available: bal.available + a });
    }
    tx.update(ref(id), { status: ok ? 'completed' : 'failed', ...extra, ...(reason ? { reason } : {}), updatedAt: Date.now() }); return x;
  });
  if (!w) return false;
  if (!ok && w.auto) {   // un envoi automatique refusé ne doit pas se répéter en boucle : on coupe l'automatique
    await db.doc(`merchant_settings/${w.merchantId}`).set({ momoAuto: false }, { merge: true });
    await notify(w.merchantId, 'Retrait automatique mobile money désactivé', 'Un envoi automatique a été refusé. Vérifiez votre numéro puis réactivez le retrait automatique.');
  }
  await notify(w.merchantId, ok ? 'Retrait mobile money envoyé' : 'Retrait mobile money refusé', ok ? `${fmtLocal(w.local)} FCFA ont été envoyés au ${w.phone} (${w.methodName}).` : `${reason ? reason + '. ' : ''}Le montant est revenu sur votre solde disponible.`);
  if (ok) await receiptMomo(id);
  return true;
}

const review = async (id: string, note: string) => {
  await ifSending(id, { status: 'needs_review', note, updatedAt: Date.now() });
  await alertAdmins('Retrait mobile money à vérifier', ['L’état d’un retrait est incertain. Vérifiez chez FeexPay s’il est parti, puis validez-le ou refusez-le dans Admin > Retraits.', note], [['Retrait', id]]).catch(() => {});
};
const nameOf = async (uid: string) => { const m = (await db.doc(`merchants/${uid}`).get()).data() ?? {}; const [f, ...r] = String(m.fullName ?? m.name ?? '').trim().replace(/[^\p{L} '-]/gu, '').split(/\s+/); return { first_name: (f || 'Client').slice(0, 30), last_name: (r.join(' ') || 'Coinvera').slice(0, 30) }; };

/** Envoie le retrait chez FeexPay. `from` : « queued » (automatique) ou « pending_admin » (bouton de l'administrateur). */
export async function sendMomo(id: string, from: 'queued' | 'pending_admin' = 'queued'): Promise<string> {
  if (!feexConfigured()) throw new HttpError(503, 'fiat_unavailable');
  const w = await db.runTransaction(async tx => { const x = (await tx.get(ref(id))).data(); if (!x || x.status !== from) return null; tx.update(ref(id), { status: 'sending', sendingAt: Date.now() }); return x; });
  if (!w) return 'skipped';
  let j: any;
  try {
    const m = payoutMethodOf(w.cc, w.methodId); if (!m) throw new HttpError(400, 'invalid_method');
    j = await feexCall('/api/payouts/public/' + m.path, { method: 'POST', body: JSON.stringify({ shop: shopId(), amount: w.local, phoneNumber: w.phone, motif: 'Retrait Coinvera', callback_info: id, ...(m.network ? { network: m.network } : {}), ...(m.names ? await nameOf(w.merchantId) : {}) }) });
  } catch (e) {
    const code = (e as HttpError).code, st = (e as HttpError).status;
    if (code === 'fiat_unavailable' || code === 'provider_busy') { await ref(id).update({ status: from, note: 'envoi impossible pour le moment' }); if (from === 'pending_admin') throw e; return from; }   // refus certain, rien n'est parti : sera repris
    if (st && st < 500 && code !== 'duplicate_payment') { await finishMomo(id, false, ['sending'], {}, code === 'invalid_phone' ? 'Numéro invalide' : 'Refusé par l’opérateur'); return 'failed'; }
    error('momo.payout_uncertain', { id, code }); await review(id, 'réponse de FeexPay perdue'); return 'needs_review';
  }
  const reference = String(j?.reference ?? ''), st = String(j?.status ?? 'PENDING').toUpperCase();
  if (reference) { await refKey(reference).set({ withdrawalId: id, at: Date.now() }); await ref(id).update({ reference }); }
  if (st === 'SUCCESSFUL') { await finishMomo(id, true, ['sending'], { via: 'provider' }); return 'completed'; }
  if (st === 'FAILED') { await finishMomo(id, false, ['sending'], {}, 'Refusé par l’opérateur'); return 'failed'; }
  if (!reference) { await review(id, 'aucune référence reçue'); return 'needs_review'; }
  await ifSending(id, { status: 'processing' }); return String((await ref(id).get()).data()?.status ?? 'processing');
}
// Le webhook peut avoir déjà réglé le retrait : on ne réécrit jamais un statut final.
const ifSending = (id: string, patch: Record<string, any>) => db.runTransaction(async tx => { const x = (await tx.get(ref(id))).data(); if (x?.status === 'sending') tx.update(ref(id), patch); });

/** Relecture du statut à la source (« Statut des payouts »). */
export async function checkMomo(id: string) {
  const x = (await ref(id).get()).data(); if (!x?.reference || !['processing', 'needs_review', 'sending'].includes(x.status)) return x?.status ?? null;
  const path = process.env.FEEXPAY_PAYOUT_STATUS_PATH ?? '/api/payouts/status/public/{reference}';
  const j = await feexCall(path.replace('{reference}', encodeURIComponent(x.reference))); const st = String(j?.data?.status ?? j?.status ?? '').toUpperCase();
  if (st === 'SUCCESSFUL') await finishMomo(id, true, ['processing', 'needs_review', 'sending'], { via: 'status' });
  else if (st === 'FAILED') await finishMomo(id, false, ['processing', 'needs_review', 'sending'], {}, 'Refusé par l’opérateur');
  return (await ref(id).get()).data()?.status ?? null;
}
/** Signal du webhook signé : on retrouve le retrait par la référence puis on relit le statut. */
export async function onMomoWebhook(reference: string) {
  const r = (await refKey(reference).get()).data(); if (!r?.withdrawalId) return false;
  await checkMomo(r.withdrawalId); return true;
}
/** Reprise par la tâche planifiée « retraits » existante. */
export async function pollMomo() {
  let n = 0; const of = async (status: string) => (await db.collection('momo_withdrawals').where('status', '==', status).limit(20).get()).docs;
  for (const d of await of('queued')) { if (Date.now() - (d.data().createdMs ?? 0) < 120_000) continue; try { await sendMomo(d.id); n++; } catch (e) { warn('momo.retry_failed', { id: d.id, message: (e as Error).message }); } }
  for (const d of await of('sending')) { if (Date.now() - (d.data().sendingAt ?? 0) < 10 * 60_000) continue; await review(d.id, 'envoi interrompu'); }
  for (const d of await of('processing')) { if (Date.now() - (d.data().sendingAt ?? 0) < 5 * 60_000) continue; try { await checkMomo(d.id); n++; } catch (e) { warn('momo.status_failed', { id: d.id, message: (e as Error).message }); } }
  return n;
}
