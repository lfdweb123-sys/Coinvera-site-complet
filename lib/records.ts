import { db } from './firebase-admin';
// Règles communes de suppression / révocation (côté utilisateur et côté admin).
// Transactions : une transaction RÉUSSIE n'est jamais supprimable. Une transaction encore « en attente » est seulement MASQUÉE (hidden) et non effacée :
// si le client paie après coup, le crédit du marchand (settlePayment) a toujours besoin du document. Les échecs / expirations sont réellement supprimés.
export const TX_SUCCESS = ['confirmed', 'completed', 'succeeded', 'success', 'paid', 'settled'];
export const TX_DEAD = ['failed', 'expired', 'cancelled', 'canceled', 'rejected'];
export type Outcome = { id: string; result: 'deleted' | 'hidden' | 'skipped'; reason?: string };
export async function removeTransaction(id: string, d: Record<string, any>): Promise<Outcome> {
  if (TX_SUCCESS.includes(String(d.status))) return { id, result: 'skipped', reason: 'transaction_successful' };
  if (TX_DEAD.includes(String(d.status))) { await db.doc(`transactions/${id}`).delete(); return { id, result: 'deleted' }; }
  await db.doc(`transactions/${id}`).update({ hidden: true, hiddenAt: new Date() }); return { id, result: 'hidden' };
}

// ---- Nettoyage des lignes « en attente » et « remboursées » (côté utilisateur), possible UNE JOURNÉE après la création ----
// Jamais supprimé : tout ce qui porte de l'argent en cours (commande réservée / en vérification, retrait en attente, paiement reçu).
export const PURGE_AFTER_MS = 24 * 3600 * 1000;
export const ORDER_COLLECTIONS = ['card_orders', 'smspva_orders', 'smspva_rentals', 'proxnum_orders', 'esim_orders', 'fivesim_orders', 'scarab_orders'] as const;
export const createdMs = (d: Record<string, any>): number => {
  const v = d.createdAtMs ?? d.createdAt ?? d.requestedAt; if (typeof v === 'number') return v;
  if (v && typeof v.toMillis === 'function') return v.toMillis(); if (v && typeof v._seconds === 'number') return v._seconds * 1000;
  const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0;
};
/** Retourne null si la ligne peut être supprimée, sinon la raison du refus. */
export function purgeBlock(c: string, d: Record<string, any>, now = Date.now()): string | null {
  const t = createdMs(d); if (!t || now - t < PURGE_AFTER_MS) return 'too_recent';
  const st = String(d.status ?? '');
  if (c === 'payment_links') return d.deleted ? 'not_allowed' : Number(d.uses ?? 0) > 0 ? 'transaction_successful' : null;
  if (c === 'withdrawals') return st === 'failed' ? null : 'withdrawal_in_progress';
  if ((ORDER_COLLECTIONS as readonly string[]).includes(c)) return d.refunded === true || st === 'refunded' || st === 'failed' ? null : 'order_in_progress';
  return 'not_allowed';
}
