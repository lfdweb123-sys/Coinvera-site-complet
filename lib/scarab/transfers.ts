import crypto from 'node:crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { fromUnits } from '../money';
import { enc, dec } from '../apikey';
import { notify, merchantLabel } from '../audit';
import { receiptTransfer } from '../receipt-events';
import { alertAdmins } from '../admin-alert';
import { info, warn, error as logError } from '../log';
import { sp, outcomeOf, SpError } from './client';
import { centsToUnits, centsToUsd } from './pricing';
import { wallet } from './catalog';
import { ensureScarabFunds } from './refill';
import { transferSettings, transferMargin } from './transfer-settings';

// Transferts internationaux (compte bancaire, mobile money, retrait en espèces).
// L'expéditeur paie : montant + frais du réseau + marge Coinvera. Les fonds sont réservés AVANT l'envoi ; un transfert échoué est rendu en entier.
const acct = (uid: string, a: string) => `merchant:${uid}:${a}`;
const REVIEW_AFTER_UNKNOWN = 20 * 3600_000;
const GIVE_UP_RETRY = 2 * 3600_000;
export const REASONS = ['family_support', 'salary', 'vendor_payment', 'education', 'personal'] as const;
export const REQUEST = z.object({
  methodId: z.number().int().positive(), amount: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/), reason: z.enum(REASONS),
  beneficiary: z.record(z.string().max(60), z.string().trim().max(200)),
  requestId: z.string().regex(/^[0-9a-zA-Z-]{8,64}$/),   // identifiant du clic : un double clic ne crée jamais deux transferts
  expectedTotal: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/),   // total affiché et accepté par l'utilisateur
});
export type Field = { key: string; label: string; required: boolean; kind: string; options: { value: string; label: string }[]; pattern: string; placeholder: string; hint: string; banks: boolean };
export type Method = { id: number; country: string; currency: string; type: string; execution: string; etaMinutes: number | null; minMinor: number; maxMinor: number; fields: Field[] };
const minor = (v: unknown) => Math.round(Number(v ?? 0) * 100);

let mc: { t: number; all: any[] } | null = null;
export const forgetMethods = () => { mc = null; };
async function rawMethods() {
  if (mc && Date.now() - mc.t < 60_000) return mc.all;
  const r = await sp('GET', '/payouts/methods'); const all = Array.isArray(r.data) ? r.data : []; mc = { t: Date.now(), all }; return all;
}
// Destinations réellement utilisables : celles qui attendent encore des informations sur notre société ne sont pas proposées.
export async function methods(): Promise<Method[]> {
  return (await rawMethods()).filter(m => !(m.sender_requirement && m.sender_requirement !== 'none' && (m.sender_missing ?? []).length))
    .map(m => ({ id: Number(m.id), country: String(m.country ?? ''), currency: String(m.currency ?? ''), type: String(m.type ?? ''), execution: String(m.execution ?? ''), etaMinutes: m.eta_minutes ?? null, minMinor: minor(m.min), maxMinor: minor(m.max),
      fields: (m.fields ?? []).map((f: any) => ({ key: String(f.key), label: String(f.label ?? f.key), required: !!f.required, kind: String(f.kind ?? 'text'), options: f.options ?? [], pattern: String(f.pattern ?? ''), placeholder: String(f.placeholder ?? ''), hint: String(f.hint ?? ''), banks: !!f.banks })) }));
}
export async function methodOf(id: number) { const m = (await methods()).find(x => x.id === id); if (!m) throw new HttpError(404, 'transfer_method_unavailable'); return m; }
export async function banksOf(id: number): Promise<{ code: string; name: string }[]> {
  await methodOf(id); const r = await sp('GET', `/payouts/methods/${id}/banks`);
  return (Array.isArray(r.data) ? r.data : []).map((b: any) => ({ code: String(b.code), name: String(b.name) }));
}

export function checkBeneficiary(m: Method, b: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of m.fields) {
    const v = (b[f.key] ?? '').trim();
    if (!v) { if (f.required) throw new HttpError(400, 'transfer_beneficiary_invalid'); continue; }
    if (f.options.length && !f.options.some(o => o.value === v)) throw new HttpError(400, 'transfer_beneficiary_invalid');
    if (f.pattern) { let re: RegExp | null = null; try { re = new RegExp(f.pattern); } catch { /* motif illisible : le prestataire tranche */ } if (re && !re.test(v)) throw new HttpError(400, 'transfer_beneficiary_invalid'); }
    out[f.key] = v;
  }
  return out;
}

// Prix calculé côté serveur à partir du devis du réseau : jamais celui du navigateur.
export async function quote(methodId: number, amount: string) {
  const s = await transferSettings(); if (!s.enabled) throw new HttpError(503, 'transfer_disabled');
  const m = await methodOf(methodId); const amountMinor = minor(amount);
  if (amountMinor < m.minMinor) throw new HttpError(400, 'transfer_below_min');
  if (m.maxMinor > 0 && amountMinor > m.maxMinor) throw new HttpError(400, 'transfer_above_max');
  let q: any;
  try { q = (await sp('POST', '/payouts/quotes', { body: { method_id: m.id, amount: centsToUsd(amountMinor) } })).data; }
  catch (e) { throw publicError(e); }
  const feeMinor = minor(q?.fee), costMinor = minor(q?.total);
  if (!(costMinor >= amountMinor) || costMinor !== amountMinor + feeMinor) { logError('transfer.quote_unreadable', { methodId }); throw new HttpError(503, 'transfer_unavailable'); }
  const marginMinor = transferMargin(costMinor, s), totalMinor = costMinor + marginMinor;
  return { method: m, amountMinor, costMinor, marginMinor, totalMinor, rate: String(q.rate ?? ''), receive: String(q.receive_estimate ?? ''), currency: String(q.currency ?? m.currency) };
}
export const quoteView = (q: Awaited<ReturnType<typeof quote>>) => ({ amount: centsToUsd(q.amountMinor), fees: centsToUsd(q.totalMinor - q.amountMinor), total: centsToUsd(q.totalMinor), rate: q.rate, receive: q.receive, currency: q.currency });

// Jamais le texte du prestataire : des codes publics.
function publicError(e: unknown): HttpError {
  if (e instanceof HttpError && !(e instanceof SpError)) return new HttpError(e.status === 502 ? 503 : e.status, 'transfer_unavailable');
  if (!(e instanceof SpError)) return new HttpError(503, 'transfer_unavailable');
  const c = e.code, f = JSON.stringify(e.fields ?? {});
  if (c === 'amount:below_method_minimum') return new HttpError(400, 'transfer_below_min');
  if (c === 'amount:above_method_maximum') return new HttpError(400, 'transfer_above_max');
  if (c === 'amount:above_own_limit' || c === 'amount:above_own_daily_limit') return new HttpError(409, 'transfer_limit');
  if (c === 'method_id:not_available') return new HttpError(409, 'transfer_method_unavailable');
  if (c === 'validation_error' && /beneficiary/.test(f)) return new HttpError(400, 'transfer_beneficiary_invalid');
  return new HttpError(503, 'transfer_unavailable');   // solde de notre portefeuille, profil expéditeur, droits de la clé : à nous de corriger
}

export const transferId = (uid: string, requestId: string) => 'tr_' + crypto.createHash('sha256').update(`${uid}|${requestId}`).digest('hex').slice(0, 40);
// Résumé lisible et masqué du bénéficiaire (les coordonnées complètes ne sont gardées que chiffrées, le temps de l'envoi).
function summary(b: Record<string, string>) {
  const name = b.account_name ?? b.name ?? b.full_name ?? [b.first_name, b.last_name].filter(Boolean).join(' ');
  const num = b.account_number ?? b.iban ?? b.phone ?? b.phone_number ?? '';
  return { name: name.slice(0, 80), tail: num ? '••••' + num.slice(-4) : '' };
}

export async function createTransfer(uid: string, p: z.infer<typeof REQUEST>) {
  const id = transferId(uid, p.requestId), ref = db.doc(`transfers/${id}`);
  const known = (await ref.get()).data();
  if (known) { if (known.status === 'failed') throw new HttpError(409, /^transfer_/.test(known.error) ? known.error : 'transfer_unavailable'); return id; }   // double clic ou nouvel essai : le même transfert
  const q = await quote(p.methodId, p.amount);
  if (q.totalMinor > minor(p.expectedTotal)) throw new HttpError(409, 'transfer_price_changed');
  const beneficiary = checkBeneficiary(q.method, p.beneficiary);
  const w = await wallet(true).catch(() => null);
  if (!w || w.mode !== 'live') throw new HttpError(503, 'transfer_unavailable');
  if (w.availableMinor < q.costMinor) { warn('transfer.wallet_low', { availableMinor: w.availableMinor, needed: q.costMinor }); void ensureScarabFunds(q.costMinor / 100).catch(() => {}); throw new HttpError(503, 'transfer_unavailable'); }
  const charge = centsToUnits(q.totalMinor);
  const payload = JSON.stringify({ client_reference: id, method_id: q.method.id, amount: centsToUsd(q.amountMinor), payment_reason: p.reason, beneficiary });
  const created = await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return false;
    const bal = await readBal(tx, uid);
    if (bal.available < charge) throw new HttpError(409, 'insufficient_balance');
    postEntry(tx, `transfer_reserve_${id}`, uid, 'transfer_reserve', [{ account: acct(uid, 'available'), dir: 'debit', amount: charge }, { account: acct(uid, 'transfer_reserved'), dir: 'credit', amount: charge }], { transferId: id });
    writeBal(tx, uid, { ...bal, available: bal.available - charge, transfer_reserved: (bal.transfer_reserved ?? 0) + charge });
    tx.create(ref, { merchantId: uid, status: 'reserved', methodId: q.method.id, country: q.method.country, type: q.method.type, currency: q.currency, reason: p.reason, to: summary(beneficiary), payloadEnc: enc(payload),
      amountMinor: q.amountMinor, costMinor: q.costMinor, marginMinor: q.marginMinor, chargeUnits: charge, rate: q.rate, receive: q.receive, attempts: 0, createdAt: FieldValue.serverTimestamp(), createdAtMs: Date.now() });
    return true;
  });
  if (created) { info('transfer.reserved', { transferId: id, merchantId: uid, charge }); await dispatch(id); }
  return id;
}

const is404 = (e: unknown) => e instanceof SpError && e.status === 404;
// Envoi. La référence est l'identifiant du transfert : la renvoyer ne fait jamais partir l'argent deux fois.
export async function dispatch(id: string) {
  const ref = db.doc(`transfers/${id}`); const t = (await ref.get()).data(); if (!t || t.status !== 'reserved') return;
  await ref.update({ attempts: (t.attempts ?? 0) + 1, lastAttemptAt: Date.now() });
  try { await apply(id, (await sp('POST', '/payouts', { bodyRaw: dec(t.payloadEnc) })).data ?? {}); }
  catch (e) {
    let out = outcomeOf(e);
    // Un refus après un envoi resté sans réponse ne prouve rien : on relit avant de rendre les fonds.
    if (out === 'definitive' && t.unknownAt) { try { await apply(id, (await sp('GET', `/payouts/${id}`)).data ?? {}); return; } catch (x) { if (!is404(x)) out = 'unknown'; } }
    if (out === 'definitive') { const pub = publicError(e); await finalize(id, false, { error: pub.code }); throw pub; }
    warn('transfer.dispatch_pending', { transferId: id, outcome: out, code: (e as HttpError).code });
    await ref.update({ lastOutcome: out, ...(out === 'unknown' && !t.unknownAt ? { unknownAt: Date.now() } : {}) });
  }
}
// Ce que dit le réseau de transfert fait foi.
export async function apply(id: string, d: Record<string, any>) {
  if (!d.status) return;
  const facts = { spId: d.id ?? null, receive: String(d.receive ?? ''), receiveFinal: !!d.receive_final, pickupCode: d.pickup_code ?? null, settlementReference: d.settlement_reference ?? null, ...(d.total != null ? { spTotalMinor: minor(d.total) } : {}), ...(d.failure_reason ? { failureReason: String(d.failure_reason).slice(0, 300) } : {}) };
  if (d.status === 'completed') await finalize(id, true, facts);
  else if (d.status === 'failed') await finalize(id, false, { ...facts, error: 'delivery_failed' });
  else {
    const ref = db.doc(`transfers/${id}`);
    await db.runTransaction(async tx => { const t = (await tx.get(ref)).data(); if (!t || !['reserved', 'processing', 'review'].includes(t.status)) return; tx.update(ref, { ...clean(facts), status: 'processing', lastOutcome: null, updatedAt: Date.now() }); });
  }
}
const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined));

// Règlement, une seule fois : fonds dépensés (livré) ou rendus en entier (échec).
export async function finalize(id: string, ok: boolean, facts: Record<string, any> = {}) {
  const ref = db.doc(`transfers/${id}`); let t: any = null;
  const done = await db.runTransaction(async tx => {
    const x = (await tx.get(ref)).data(); if (!x || x.status === 'completed' || x.status === 'failed') return false;
    const bal = await readBal(tx, x.merchantId), charge = x.chargeUnits as number, uid = x.merchantId as string; t = x;
    if (ok) {
      const real = Number(facts.spTotalMinor ?? x.costMinor);
      if (real > x.costMinor) logError('transfer.cost_above_quote', { transferId: id, quoted: x.costMinor, real });
      const cost = Math.min(charge, centsToUnits(real));
      postEntry(tx, `transfer_done_${id}`, uid, 'transfer_done', [{ account: acct(uid, 'transfer_reserved'), dir: 'debit', amount: charge }, { account: 'central:funds', dir: 'credit', amount: cost }, ...(charge - cost > 0 ? [{ account: 'platform:revenue', dir: 'credit' as const, amount: charge - cost }] : [])], { transferId: id });
      writeBal(tx, uid, { ...bal, transfer_reserved: (bal.transfer_reserved ?? 0) - charge });
      tx.update(ref, { ...clean(facts), status: 'completed', payloadEnc: null, completedAtMs: Date.now(), updatedAt: Date.now() });
    } else {
      postEntry(tx, `transfer_release_${id}`, uid, 'transfer_release', [{ account: acct(uid, 'transfer_reserved'), dir: 'debit', amount: charge }, { account: acct(uid, 'available'), dir: 'credit', amount: charge }], { transferId: id });
      writeBal(tx, uid, { ...bal, available: bal.available + charge, transfer_reserved: (bal.transfer_reserved ?? 0) - charge });
      tx.update(ref, { ...clean(facts), status: 'failed', payloadEnc: null, updatedAt: Date.now() });
    }
    return true;
  });
  if (!done) return false;
  info('transfer.final', { transferId: id, ok, error: facts.error });
  const amount = `${centsToUsd(t.amountMinor)} $`;
  if (ok) await receiptTransfer(id);
  if (ok) await notify(t.merchantId, 'Transfert d’argent livré', `Votre transfert de ${amount} a été livré.${facts.pickupCode ? ' Le code de retrait à donner au bénéficiaire est affiché sur la page Transferts d’argent.' : ''}`, '/dashboard/transferts');
  else await notify(t.merchantId, 'Transfert d’argent échoué', `Votre transfert de ${amount} n’a pas pu être effectué. Montant et frais ont été remis sur votre solde.`, '/dashboard/transferts');
  return true;
}

async function toReview(id: string, reason: string) {
  const ref = db.doc(`transfers/${id}`); let moved = '';
  await db.runTransaction(async tx => { const t = (await tx.get(ref)).data(); if (!t || t.status !== 'reserved') return; moved = t.merchantId; tx.update(ref, { status: 'review', reviewReason: reason, updatedAt: Date.now() }); });
  if (!moved) return;
  logError('transfer.needs_review', { transferId: id, reason });
  await alertAdmins('Transfert à vérifier', ['Un transfert est resté sans réponse claire. Vérifiez-le chez le prestataire puis tranchez dans Admin > Transferts d’argent.'], [['Utilisateur', await merchantLabel(moved).catch(() => moved)], ['Transfert', id]]).catch(() => {});
}

// Rapprochement : on relit toujours à la source avant d'agir.
export async function reconcileTransfer(id: string) {
  if (!/^tr_[0-9a-f]{40}$/.test(id)) return null;
  const ref = db.doc(`transfers/${id}`); const t = (await ref.get()).data(); if (!t || !['reserved', 'processing', 'review'].includes(t.status)) return t ?? null;
  const age = Date.now() - (t.createdAtMs ?? 0);
  try { await apply(id, (await sp('GET', `/payouts/${id}`)).data ?? {}); }
  catch (e) {
    if (is404(e) && t.status === 'reserved') {   // jamais arrivé chez eux
      if (t.lastOutcome === 'retry' && age > GIVE_UP_RETRY) await finalize(id, false, { error: 'transfer_unavailable' });
      else if (t.unknownAt && Date.now() - t.unknownAt > REVIEW_AFTER_UNKNOWN) await toReview(id, 'unknown_outcome_too_long');
      else if (age > 30_000) await dispatch(id).catch(() => {});
    } else {
      warn('transfer.read_failed', { transferId: id, message: (e as Error).message });
      if (t.unknownAt && Date.now() - t.unknownAt > REVIEW_AFTER_UNKNOWN) await toReview(id, 'unknown_outcome_too_long');
    }
  }
  return (await ref.get()).data() ?? null;
}
export async function pollTransfers() {
  let n = 0;
  for (const st of ['reserved', 'processing', 'review']) for (const d of (await db.collection('transfers').where('status', '==', st).limit(50).get()).docs) { await reconcileTransfer(d.id).catch(e => warn('transfer.poll_failed', { transferId: d.id, message: (e as Error).message })); n++; }
  return n;
}

export const transferView = (id: string, t: Record<string, any>) => ({
  id, status: t.status === 'review' || t.status === 'reserved' ? 'pending' : t.status, country: t.country, type: t.type, currency: t.currency, to: t.to ?? { name: '', tail: '' },
  amount: centsToUsd(t.amountMinor ?? 0), total: fromUnits(t.chargeUnits ?? 0), receive: t.receive ?? '', receiveFinal: !!t.receiveFinal, pickupCode: t.status === 'completed' ? t.pickupCode ?? null : null, createdAt: t.createdAtMs ?? 0,
});
export async function myTransfers(uid: string) {
  return (await db.collection('transfers').where('merchantId', '==', uid).get()).docs.map(d => transferView(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
}
export async function ownedTransfer(uid: string, id: string) {
  const t = /^tr_[0-9a-f]{40}$/.test(id) ? (await db.doc(`transfers/${id}`).get()).data() : null;
  if (!t || t.merchantId !== uid) throw new HttpError(404, 'transfer_not_found');
  return t;
}
export async function proofOf(uid: string, id: string) {
  const t = await ownedTransfer(uid, id); if (t.status !== 'completed') throw new HttpError(404, 'transfer_no_proof');
  let r; try { r = await sp('GET', `/payouts/${id}/proof`, { binary: true }); } catch (e) { throw is404(e) ? new HttpError(404, 'transfer_no_proof') : publicError(e); }
  const type = (r.contentType ?? '').split(';')[0].trim(); const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'application/pdf': 'pdf' } as Record<string, string>)[type];
  if (!ext) throw new HttpError(404, 'transfer_no_proof');
  return { bytes: r.data as Buffer, type, name: `justificatif-transfert-${id.slice(3, 11)}.${ext}` };
}
