import type { Transaction } from 'firebase-admin/firestore';
import { db } from './firebase-admin';
import { HttpError } from './auth';
import { postEntry, readBal, writeBal } from './ledger';
import { fromUnits, toUnits } from './money';
import { notify } from './audit';
import { info, warn } from './log';
// Compte bloqué : un dépôt (crypto ou mobile money FeexPay) est crédité sur le compartiment « vault_locked » (jamais retirable ni dépensable) jusqu'à la date de déblocage choisie.
// La date de déblocage est fixée à la création, dans le futur, et n'est JAMAIS modifiable (aucune route ni aucune écriture ne la change). La date du dépôt est celle de l'encaissement réel.
// Au déblocage, le montant passe sur le solde disponible (écriture comptable vault_release_{id}, idempotente).
export const VAULT_MIN = 5, VAULT_MAX = 10_000, MIN_LEAD_MS = 24 * 3600_000, MAX_LEAD_MS = 10 * 365 * 24 * 3600_000;
export const lockRef = (id: string) => db.doc(`vault_locks/${id}`);
export const cleanName = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} '’.,&-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80);
/** Date choisie (AAAA-MM-JJ) -> 00:00 UTC de ce jour. Doit être au moins 24 h dans le futur : une date passée ou trop proche est refusée. */
export function parseUnlock(date: string, now = Date.now()): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'invalid_date');
  const t = Date.parse(date + 'T00:00:00Z'); if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date) throw new HttpError(400, 'invalid_date');
  if (t < now + MIN_LEAD_MS) throw new HttpError(400, 'date_in_past'); if (t > now + MAX_LEAD_MS) throw new HttpError(400, 'date_too_far'); return t;
}
export const lockView = (id: string, o: Record<string, any>, now = Date.now()) => ({ id, status: o.status, depositorName: o.depositorName, amount: fromUnits(o.amountUnits), unlockAt: o.unlockAt, createdAt: o.createdAt, paidAt: o.paidAt ?? null, releasedAt: o.releasedAt ?? null,
  via: o.paidVia?.type ?? null, receipt: ['locked', 'released'].includes(o.status), canRelease: o.status === 'locked' && o.unlockAt <= now, receiptNo: o.receiptNo ?? null });
export async function createLock(uid: string, input: { name: string; amount: string; date: string }) {
  const name = cleanName(input.name); if (name.length < 2) throw new HttpError(400, 'invalid_name');
  const amountUnits = toUnits(input.amount); if (!(amountUnits >= VAULT_MIN * 1e6 && amountUnits <= VAULT_MAX * 1e6)) throw new HttpError(400, 'invalid_amount');
  const now = Date.now(), unlockAt = parseUnlock(input.date, now);
  const open = (await db.collection('vault_locks').where('merchantId', '==', uid).where('status', '==', 'awaiting').get()).docs.filter(d => d.data().createdAt > now - 7 * 24 * 3600_000).length;
  if (open >= 5) throw new HttpError(429, 'too_many_pending');
  const ref = db.collection('vault_locks').doc(), o = { merchantId: uid, depositorName: name, amountUnits, unlockAt, status: 'awaiting', createdAt: now };
  await ref.set(o); info('vault.created', { lockId: ref.id, merchantId: uid, amountUnits, unlockAt }); return lockView(ref.id, o);
}
/** Avant de créer un paiement (crypto ou mobile money) pour ce compte bloqué : il doit appartenir à l'utilisateur et attendre son paiement. Retourne le montant EXACT à payer. */
export async function lockToPay(uid: string, id: string): Promise<number> {
  const o = (await lockRef(id).get()).data(); if (!o || o.merchantId !== uid) throw new HttpError(404, 'not_found');
  if (o.status !== 'awaiting') throw new HttpError(409, 'already_paid'); return o.amountUnits;
}
/** À appeler DANS la transaction de crédit d'un dépôt, après readBal et avant toute écriture. Retourne le compartiment à créditer et, si le dépôt finance ce compte bloqué, la fonction qui le marque payé. */
export async function vaultCredit(tx: Transaction, vaultId: string | undefined, uid: string, amount: number, via: Record<string, any>): Promise<{ bucket: 'vault_locked' | null; mark: () => void }> {
  if (!vaultId) return { bucket: null, mark: () => {} };
  const o = (await tx.get(lockRef(vaultId))).data();
  // Compte bloqué introuvable, déjà financé (deuxième paiement) ou montant différent : l'argent reçu n'est jamais perdu, il va sur le solde disponible.
  if (!o || o.merchantId !== uid || o.status !== 'awaiting' || o.amountUnits !== amount) { warn('vault.credit_fallback', { vaultId, merchantId: uid }); return { bucket: null, mark: () => {} }; }
  const paidAt = Date.now(), receiptNo = 'CB-' + vaultId.replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase();
  return { bucket: 'vault_locked', mark: () => tx.update(lockRef(vaultId), { status: 'locked', paidAt, receiptNo, paidVia: via }) };
}
export async function afterVaultCredit(vaultId: string, uid: string, amount: number) {
  const o = (await lockRef(vaultId).get()).data(); if (!o || o.status !== 'locked') return;
  info('vault.locked', { lockId: vaultId, merchantId: uid, amount });
  await notify(uid, 'Dépôt bloqué', `${fromUnits(amount).replace(/0+$/, '').replace(/\.$/, '')} $ sont bloqués jusqu'au ${new Date(o.unlockAt).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' })}.`).catch(() => {});
  const { receiptVault } = await import('./receipt-events'); await receiptVault(vaultId);
}
/** Déblocage : le montant passe du compte bloqué au solde disponible, une seule fois, uniquement si la date est atteinte. */
export async function release(id: string, now = Date.now()): Promise<boolean> {
  let uid = '', amt = 0;
  const ok = await db.runTransaction(async tx => {
    const o = (await tx.get(lockRef(id))).data(); if (!o || o.status !== 'locked' || o.unlockAt > now) return false;
    uid = o.merchantId; amt = o.amountUnits; const bal = await readBal(tx, uid); if ((bal.vault_locked ?? 0) < amt) throw new Error('vault_balance_mismatch');
    postEntry(tx, `vault_release_${id}`, uid, 'vault_release', [{ account: `merchant:${uid}:vault_locked`, dir: 'debit', amount: amt }, { account: `merchant:${uid}:available`, dir: 'credit', amount: amt }], { lockId: id });
    writeBal(tx, uid, { ...bal, vault_locked: bal.vault_locked - amt, available: bal.available + amt }); tx.update(lockRef(id), { status: 'released', releasedAt: now }); return true;
  });
  if (ok) { info('vault.released', { lockId: id, merchantId: uid, amount: amt }); await notify(uid, 'Compte bloqué débloqué', `${fromUnits(amt).replace(/0+$/, '').replace(/\.$/, '')} $ sont maintenant disponibles sur votre solde.`).catch(() => {}); }
  return ok;
}
export async function releaseMine(uid: string, now = Date.now()) { let n = 0; for (const d of (await db.collection('vault_locks').where('merchantId', '==', uid).where('status', '==', 'locked').get()).docs) if (d.data().unlockAt <= now && await release(d.id, now).catch(e => { warn('vault.release_failed', { id: d.id, message: (e as Error).message }); return false; })) n++; return n; }
/** Cron : débloque tout ce dont la date est atteinte. */
export async function releaseDue(now = Date.now()) { let n = 0; for (const d of (await db.collection('vault_locks').where('status', '==', 'locked').limit(200).get()).docs) if (d.data().unlockAt <= now && await release(d.id, now).catch(e => { warn('vault.release_failed', { id: d.id, message: (e as Error).message }); return false; })) n++; return n; }
