import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { fromUnits, toUnits } from '../money';
import { notify } from '../audit';
import { info, warn } from '../log';
import { cardSettings } from './settings';
import { alertAdmins } from '../admin-alert';
import { usagePrice } from './pricing';
import { ci } from './cryptoinfra';
import { requireHolder } from './holder';
// Refacturation des frais de cartes. Source unique : les prélèvements réels de CryptoInfra sur notre portefeuille de cartes
// (GET /v1/cards/wallet/charges) : frais d'usage (paiement, refus, 3-D Secure, mensuel, retrait DAB, Apple/Google Pay), frais de l'émetteur
// qu'une carte vide n'a pas pu payer, amendes. Chaque ligne est refacturée UNE fois au titulaire de la carte, avec la marge (au moins 1 %).
// Chaque frais est un document `card_fees/{clé}` : « paid » s'il a pu être prélevé tout de suite, sinon « due » (créance reprise à chaque passage du cron).
// Prélèvement : crédit cartes d'abord, puis solde Coinvera. Le coût CryptoInfra va à central:funds, l'écart est notre revenu.
export const DAY = 86_400_000;
export type FeeKind = 'usage' | 'shortfall' | 'fine';
export const FEE_LABEL: Record<FeeKind, string> = { usage: 'Frais d’utilisation de la carte', shortfall: 'Frais de l’émetteur non couverts par la carte', fine: 'Amende de l’émetteur pour paiements refusés' };
const acct = (uid: string, a: string) => `merchant:${uid}:${a}`;
type Charge = { at?: number; key: string; uid: string; cardId: number | null; kind: FeeKind; amount: number; cost: number; meta?: object };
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
  await db.runTransaction(async tx => { if ((await tx.get(ref)).exists) return; tx.create(ref, { merchantId: c.uid, cardId: c.cardId, kind: c.kind, amountUnits, costUnits: Math.round(c.cost), status: 'due', createdAt: c.at ?? Date.now(), ...(c.meta ?? {}) }); });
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

// ───── Reprise des prélèvements de CryptoInfra ─────
const KIND: Record<string, FeeKind> = { rail_fee: 'usage', issuer_shortfall: 'shortfall', fine: 'fine' };
export async function syncCharges(now = Date.now()) {
  const meta = db.doc('card_fee_meta/charges'); let since = (await meta.get()).data()?.since as number | undefined;
  if (!since) { since = now; await meta.set({ since }); }   // aucune rétro-facturation des prélèvements antérieurs à la mise en service
  const s = await cardSettings(); const rows = ((await ci('GET', '/v1/cards/wallet/charges', { query: { limit: 500 } })).data?.charges ?? []) as any[];
  let billed = 0, unmatched = 0;
  for (const r of rows) {
    const id = String(r.id ?? '').replace(/[^0-9A-Za-z_-]/g, ''), at = Date.parse(String(r.created_at ?? '')); const cost = toUnits(String(r.amount ?? '0'));
    if (!id || !(at >= since) || !(cost > 0)) continue;
    if ((await db.doc(`card_fees/ci_${id}`).get()).exists) continue;
    const cardId = Number(r.card_id), owner = Number.isFinite(cardId) && cardId > 0 ? (await db.doc(`card_items/${cardId}`).get()).data()?.merchantId : null;
    if (!owner) {   // prélèvement non rattachable à une carte d'utilisateur : à la charge de la plateforme, signalé une fois
      try { await db.doc(`card_fee_unmatched/${id}`).create({ cost, at, kind: r.kind ?? null }); unmatched++; await alertAdmins('Cartes : prélèvement non rattaché', ['CryptoInfra a prélevé un frais qu’aucune carte d’utilisateur ne permet de refacturer.'], [['Montant', `${fromUnits(cost)} $`], ['Type', String(r.kind ?? '')], ['Détail', String(r.description ?? '').slice(0, 200)]]); } catch { /* déjà signalé */ }
      continue;
    }
    await charge({ key: `ci_${id}`, uid: owner, cardId, kind: KIND[String(r.kind)] ?? 'usage', amount: usagePrice(cost, s.usageMarkupBps), cost, at, meta: { ciChargeId: id } }); billed++;
  }
  return { billed, unmatched };
}

// ───── Passage du cron : nouveaux prélèvements, créances, blocage et déblocage ─────
const OPEN = ['active', 'frozen', 'suspended', 'blocked', 'issuing'];
export async function runPeriodic(now = Date.now()) {
  const s = await cardSettings(); const out = { billed: 0, collected: 0, blocked: 0, unblocked: 0, notified: 0 };
  try { out.billed = (await syncCharges(now)).billed; } catch (e) { warn('cards.charges_sync_failed', { message: (e as Error).message }); }
  const items = await db.collection('card_items').where('status', 'in', OPEN).get();
  // Créances : reprise, rappel quotidien, blocage après le délai de grâce, déblocage dès que tout est payé.
  const due = await db.collection('card_fees').where('status', '==', 'due').get(); const users = new Set(due.docs.map(d => d.data().merchantId as string));
  for (const uid of users) { const r = await collectDue(uid).catch(() => ({ paid: 0, due: 1 })); out.collected += r.paid; }
  const left = (await db.collection('card_fees').where('status', '==', 'due').get()).docs.map(d => d.data());
  const byUser = new Map<string, typeof left>(); for (const f of left) byUser.set(f.merchantId, [...(byUser.get(f.merchantId) ?? []), f]);
  for (const [uid, fs] of byUser) {
    const oldest = Math.min(...fs.map(f => f.createdAt)), total = fs.reduce((a, f) => a + f.amountUnits, 0);
    const late = now - oldest >= s.feeGraceDays * DAY, noticeRef = db.doc(`card_fee_notices/${uid}`), last = (await noticeRef.get()).data()?.at ?? 0;
    if (now - last >= DAY) { await notify(uid, 'Frais de carte impayés', `${fromUnits(total)} $ de frais de carte sont dus. Rechargez votre solde${late ? ' : vos cartes sont bloquées tant que ces frais ne sont pas réglés' : ` avant ${s.feeGraceDays} jours pour éviter le blocage de vos cartes`}.`).catch(() => {}); await noticeRef.set({ at: now }); out.notified++; }
    if (late) for (const d of items.docs) { const c = d.data(); if (c.merchantId !== uid || c.feeBlockedAt || !['active'].includes(c.status)) continue; try { const h = await requireHolder(uid); await ci('POST', `/v1/cards/${d.id}/freeze`, { body: { user_id: h.externalId } }); await d.ref.set({ feeBlockedAt: now, status: 'frozen', updatedAt: now }, { merge: true }); out.blocked++; info('cards.fee_block', { cardId: d.id, merchantId: uid }); } catch (e) { warn('cards.fee_block_failed', { cardId: d.id, message: (e as Error).message }); } }
  }
  // Déblocage automatique des cartes bloquées pour impayé dont plus rien n'est dû.
  for (const d of items.docs) { const c = d.data(); if (!c.feeBlockedAt || byUser.has(c.merchantId)) continue; try { const h = await requireHolder(c.merchantId); await ci('POST', `/v1/cards/${d.id}/unfreeze`, { body: { user_id: h.externalId } }); await d.ref.set({ feeBlockedAt: null, status: 'active', updatedAt: Date.now() }, { merge: true }); out.unblocked++; await notify(c.merchantId, 'Carte débloquée', 'Vos frais de carte sont réglés : la carte est de nouveau utilisable.').catch(() => {}); } catch (e) { warn('cards.fee_unblock_failed', { cardId: d.id, message: (e as Error).message }); } }
  return out;
}
