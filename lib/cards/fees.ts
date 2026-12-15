import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { bps, fromUnits, toUnits } from '../money';
import { notify } from '../audit';
import { info, warn } from '../log';
import { cardSettings } from './settings';
import { CI_COSTS } from './pricing';
import { ci } from './cryptoinfra';
import { requireHolder } from './holder';
// Facturation des frais récurrents et d'usage des cartes (mensuel, annuel sans KYC, paiements/refus/3-D Secure, Apple/Google Pay, déblocage).
// Chaque frais est un document `card_fees/{clé}` créé UNE fois (idempotent) : « paid » s'il a pu être prélevé tout de suite, sinon « due » (créance reprise à chaque passage du cron).
// Prélèvement : crédit cartes d'abord, puis solde Coinvera. Le coût CryptoInfra va à central:funds, l'écart est notre revenu.
export const DAY = 86_400_000, MONTH = 30 * DAY, YEAR = 365 * DAY;
export type FeeKind = 'monthly' | 'annual' | 'payment' | 'decline' | 'threeds' | 'applepay' | 'googlepay' | 'unblock';
export const FEE_LABEL: Record<FeeKind, string> = { monthly: 'Frais mensuels de carte', annual: 'Renouvellement annuel de la carte sans KYC', payment: 'Frais de paiement par carte', decline: 'Frais de paiement refusé', threeds: 'Frais de contrôle 3-D Secure', applepay: 'Frais Apple Pay', googlepay: 'Frais Google Pay / Samsung Pay', unblock: 'Frais de déblocage de carte' };
const acct = (uid: string, a: string) => `merchant:${uid}:${a}`;
// Coût réel supporté par Coinvera (part portefeuille du programme) pour chaque type de frais.
const costOf = (k: FeeKind, base: number) => toUnits(({ monthly: CI_COSTS.monthlyWallet, annual: CI_COSTS.annualPrivacy, payment: CI_COSTS.paymentWallet, decline: CI_COSTS.paymentWallet, threeds: CI_COSTS.paymentWallet, unblock: CI_COSTS.unblock } as Record<string, number>)[k] ?? 0) + (k === 'applepay' ? bps(base, CI_COSTS.applePayBps) : k === 'googlepay' ? bps(base, CI_COSTS.googlePayBps) : 0);

type Charge = { at?: number; key: string; uid: string; cardId: number | null; kind: FeeKind; amount: number; base?: number; meta?: object };
// Tente le prélèvement d'un frais déjà enregistré ; true si payé. Atomique : transaction unique sur le solde, le registre et le document du frais.
async function settle(key: string): Promise<boolean> {
  const ref = db.doc(`card_fees/${key}`); let paid = false;
  await db.runTransaction(async tx => {
    const f = (await tx.get(ref)).data(); if (!f || f.status === 'paid') { paid = f?.status === 'paid'; return; }
    const bal = await readBal(tx, f.merchantId), amount = f.amountUnits as number;
    if ((bal.card_credit ?? 0) + bal.available < amount) return;   // créance : reprise au prochain passage
    const credit = Math.min(bal.card_credit ?? 0, amount), avail = amount - credit, cost = Math.min(amount, f.costUnits ?? 0);
    const lines: any[] = []; if (credit) lines.push({ account: acct(f.merchantId, 'card_credit'), dir: 'debit', amount: credit }); if (avail) lines.push({ account: acct(f.merchantId, 'available'), dir: 'debit', amount: avail });
    if (cost) lines.push({ account: 'central:funds', dir: 'credit', amount: cost }); if (amount - cost > 0) lines.push({ account: 'platform:revenue', dir: 'credit', amount: amount - cost });
    postEntry(tx, `card_fee_${key}`, f.merchantId, 'card_fee', lines, { cardId: f.cardId ?? null, kind: f.kind });
    writeBal(tx, f.merchantId, { ...bal, available: bal.available - avail, card_credit: (bal.card_credit ?? 0) - credit, card_fees_paid: (bal.card_fees_paid ?? 0) + amount });
    tx.update(ref, { status: 'paid', paidAt: Date.now(), paidCredit: credit, paidAvail: avail }); paid = true;
  });
  return paid;
}
/** Enregistre (une seule fois) puis prélève un frais. Retourne l'état final : 'paid' | 'due' | 'skipped' (montant nul). */
export async function charge(c: Charge): Promise<'paid' | 'due' | 'skipped'> {
  const amountUnits = Math.round(c.amount); if (amountUnits <= 0) return 'skipped';
  const ref = db.doc(`card_fees/${c.key}`);
  await db.runTransaction(async tx => { if ((await tx.get(ref)).exists) return; tx.create(ref, { merchantId: c.uid, cardId: c.cardId, kind: c.kind, amountUnits, costUnits: costOf(c.kind, c.base ?? 0), status: 'due', createdAt: c.at ?? Date.now(), ...(c.meta ?? {}) }); });
  return (await settle(c.key)) ? 'paid' : 'due';
}
// Reprend les créances d'un utilisateur (ancienne en premier). Appelé par le cron, après un dépôt, avant une fermeture.
export async function collectDue(uid: string): Promise<{ paid: number; due: number }> {
  const q = await db.collection('card_fees').where('merchantId', '==', uid).where('status', '==', 'due').get(); let paid = 0;
  for (const d of q.docs.sort((a, b) => a.data().createdAt - b.data().createdAt)) if (await settle(d.id)) paid++;
  return { paid, due: q.size - paid };
}
export async function dueOf(uid: string, cardId?: number) {
  const q = await db.collection('card_fees').where('merchantId', '==', uid).where('status', '==', 'due').get();
  const rows = q.docs.map(d => d.data()).filter(f => cardId == null || f.cardId === cardId); return { count: rows.length, units: rows.reduce((a, f) => a + f.amountUnits, 0), oldest: rows.length ? Math.min(...rows.map(f => f.createdAt)) : null };
}
/** Avant une opération qui engage de l'argent (émission, recharge) : les frais impayés doivent d'abord être réglés. */
export async function assertNoDue(uid: string) {
  await collectDue(uid).catch(() => {}); const d = await dueOf(uid); if (d.count) throw new HttpError(409, 'card_fees_due');
}

// ───── Frais d'usage : un événement de transaction = au plus un frais par type (clé dérivée de l'identifiant de transaction).
export type Tx = { id?: string | number; transId?: string | number; transType?: number | string; transStatus?: number | string; transCurrency?: string; transCurrencyAmt?: string | number; [k: string]: any };
const text = (t: Tx) => [t.walletType, t.tokenType, t.payWith, t.payment_method, t.paymentMethod, t.wallet, t.channel, t.transTypeName, t.eventType, t.type].map(x => String(x ?? '')).join(' ').toLowerCase();
export function classify(t: Tx): { main: 'payment' | 'decline' | 'threeds' | null; wallet: 'applepay' | 'googlepay' | null } {
  const type = String(t.transType ?? ''), st = String(t.transStatus ?? ''), tx = text(t);
  const main = /3ds|3-d|three.?d|secure/.test(tx) && type !== '170' ? 'threeds' : type === '170' && st === '2' ? 'payment' : type === '170' && st === '3' ? 'decline' : null;
  const wallet = /apple/.test(tx) ? 'applepay' : /google|samsung/.test(tx) ? 'googlepay' : null;
  return { main, wallet };
}
export async function chargeUsage(uid: string, cardId: number, t: Tx) {
  const s = await cardSettings(); const id = String(t.id ?? t.transId ?? ''); if (!id) { warn('cards.usage_no_tx_id', { cardId }); return []; }
  const { main, wallet } = classify(t); const out: string[] = []; const base = ['USD', 'USDT', 'USDC'].includes(String(t.transCurrency ?? '').toUpperCase()) ? toUnits(t.transCurrencyAmt ?? 0) : 0;
  if (main) out.push(await charge({ key: `usage_${main}_${cardId}_${id}`, uid, cardId, kind: main, amount: toUnits(main === 'payment' ? s.paymentFee : main === 'decline' ? s.declineFee : s.threeDsFee), meta: { txId: id } }));
  if (wallet && main === 'payment' && base > 0) out.push(await charge({ key: `usage_${wallet}_${cardId}_${id}`, uid, cardId, kind: wallet, base, amount: bps(base, wallet === 'applepay' ? s.applePayBps : s.googlePayBps), meta: { txId: id } }));
  return out;
}
/** Déblocage d'une carte bloquée par l'émetteur : 2 $ chez CryptoInfra, refacturés avant l'action ; remboursés si l'action échoue. */
export async function chargeUnblock(uid: string, cardId: number, attempt: string): Promise<string> {
  const s = await cardSettings(); const key = `unblock_${cardId}_${attempt}`;
  const r = await charge({ key, uid, cardId, kind: 'unblock', amount: toUnits(s.unblockFee) }); if (r !== 'paid') throw new HttpError(409, 'insufficient_balance'); return key;
}
export async function refundFee(key: string) {
  const ref = db.doc(`card_fees/${key}`);
  await db.runTransaction(async tx => {
    const f = (await tx.get(ref)).data(); if (!f || f.status !== 'paid' || f.refunded) return; const bal = await readBal(tx, f.merchantId); const cost = Math.min(f.amountUnits, f.costUnits ?? 0);
    const lines: any[] = []; if (cost) lines.push({ account: 'central:funds', dir: 'debit', amount: cost }); if (f.amountUnits - cost > 0) lines.push({ account: 'platform:revenue', dir: 'debit', amount: f.amountUnits - cost });
    if (f.paidCredit) lines.push({ account: acct(f.merchantId, 'card_credit'), dir: 'credit', amount: f.paidCredit }); if (f.paidAvail) lines.push({ account: acct(f.merchantId, 'available'), dir: 'credit', amount: f.paidAvail });
    postEntry(tx, `card_fee_refund_${key}`, f.merchantId, 'card_fee_refund', lines, { cardId: f.cardId ?? null });
    writeBal(tx, f.merchantId, { ...bal, available: bal.available + (f.paidAvail ?? 0), card_credit: (bal.card_credit ?? 0) + (f.paidCredit ?? 0), card_fees_paid: (bal.card_fees_paid ?? 0) - f.amountUnits }); tx.update(ref, { refunded: true, refundedAt: Date.now() });
  });
}

// ───── Facturation périodique (cron) ─────
const OPEN = ['active', 'frozen', 'suspended', 'blocked', 'issuing'];
const anchorOf = (c: Record<string, any>) => { const t = Date.parse(String(c.issuedAt ?? '')); return Number.isFinite(t) ? t : (c.firstSeenAt ?? c.updatedAt ?? Date.now()); };
// Première échéance FUTURE (pas de rétro-facturation des cartes déjà ouvertes avant la mise en service des frais).
const nextAfter = (anchor: number, step: number, now: number) => anchor + Math.max(1, Math.ceil((now - anchor + 1) / step)) * step;
export async function runPeriodic(now = Date.now()) {
  const s = await cardSettings(); const out = { monthly: 0, annual: 0, collected: 0, blocked: 0, unblocked: 0, notified: 0 };
  let privacy = new Set<string>(); try { const { products } = await import('./catalog'); privacy = new Set((await products()).filter(p => !p.requires_kyc).map(p => String(p.code))); } catch { /* sans catalogue : pas de renouvellement annuel ce passage */ }
  const items = await db.collection('card_items').where('status', 'in', OPEN).get();
  for (const d of items.docs) {
    const c = d.data(); if (c.closeRequestedAt || !c.merchantId || c.status === 'issuing') continue; const id = Number(d.id), upd: Record<string, any> = {};
    if (!c.feeNextAt) { upd.feeNextAt = nextAfter(anchorOf(c), MONTH, now); upd.firstSeenAt = c.firstSeenAt ?? now; }
    else { let n = c.feeNextAt as number, guard = 0; while (n <= now && guard++ < 12) { await charge({ key: `monthly_${id}_${n}`, uid: c.merchantId, cardId: id, kind: 'monthly', at: now, amount: toUnits(s.monthlyFee), meta: { period: n } }); out.monthly++; n += MONTH; } upd.feeNextAt = n; }
    if (privacy.has(String(c.productCode))) {
      if (!c.annualNextAt) upd.annualNextAt = nextAfter(anchorOf(c), YEAR, now);
      else if (c.annualNextAt <= now) { await charge({ key: `annual_${id}_${c.annualNextAt}`, uid: c.merchantId, cardId: id, kind: 'annual', at: now, amount: toUnits(s.annualFee), meta: { period: c.annualNextAt } }); out.annual++; upd.annualNextAt = c.annualNextAt + YEAR; await notify(c.merchantId, 'Carte sans KYC renouvelée', `Le renouvellement annuel (${s.annualFee} $) a été prélevé ou mis en attente de paiement.`).catch(() => {}); }
    }
    if (Object.keys(upd).length) await d.ref.set({ ...upd, updatedAt: Date.now() }, { merge: true });
  }
  // Créances : reprise, rappel quotidien, blocage après le délai de grâce, déblocage dès que tout est payé.
  const due = await db.collection('card_fees').where('status', '==', 'due').get(); const users = new Set(due.docs.map(d => d.data().merchantId as string));
  for (const uid of users) { const r = await collectDue(uid).catch(() => ({ paid: 0, due: 1 })); out.collected += r.paid; }
  const left = (await db.collection('card_fees').where('status', '==', 'due').get()).docs.map(d => d.data());
  const byUser = new Map<string, typeof left>(); for (const f of left) byUser.set(f.merchantId, [...(byUser.get(f.merchantId) ?? []), f]);
  for (const [uid, fs] of byUser) {
    const oldest = Math.min(...fs.map(f => f.createdAt)), total = fs.reduce((a, f) => a + f.amountUnits, 0), cards = [...new Set(fs.filter(f => f.cardId).map(f => f.cardId as number))];
    const late = now - oldest >= s.feeGraceDays * DAY, noticeRef = db.doc(`card_fee_notices/${uid}`), last = (await noticeRef.get()).data()?.at ?? 0;
    if (now - last >= DAY) { await notify(uid, 'Frais de carte impayés', `${fromUnits(total)} $ de frais de carte sont dus. Rechargez votre solde${late ? ' : vos cartes sont bloquées tant que ces frais ne sont pas réglés' : ` avant ${s.feeGraceDays} jours pour éviter le blocage de vos cartes`}.`).catch(() => {}); await noticeRef.set({ at: now }); out.notified++; }
    if (late) for (const d of items.docs) { const c = d.data(); if (c.merchantId !== uid || c.feeBlockedAt || !['active'].includes(c.status)) continue; try { const h = await requireHolder(uid); await ci('POST', `/v1/cards/${d.id}/freeze`, { body: { user_id: h.externalId } }); await d.ref.set({ feeBlockedAt: now, status: 'frozen', updatedAt: now }, { merge: true }); out.blocked++; info('cards.fee_block', { cardId: d.id, merchantId: uid }); } catch (e) { warn('cards.fee_block_failed', { cardId: d.id, message: (e as Error).message }); } }
    void cards;
  }
  // Déblocage automatique des cartes bloquées pour impayé dont plus rien n'est dû.
  for (const d of items.docs) { const c = d.data(); if (!c.feeBlockedAt || byUser.has(c.merchantId)) continue; try { const h = await requireHolder(c.merchantId); await ci('POST', `/v1/cards/${d.id}/unfreeze`, { body: { user_id: h.externalId } }); await d.ref.set({ feeBlockedAt: null, status: 'active', updatedAt: Date.now() }, { merge: true }); out.unblocked++; await notify(c.merchantId, 'Carte débloquée', 'Vos frais de carte sont réglés : la carte est de nouveau utilisable.').catch(() => {}); } catch (e) { warn('cards.fee_unblock_failed', { cardId: d.id, message: (e as Error).message }); } }
  return out;
}
