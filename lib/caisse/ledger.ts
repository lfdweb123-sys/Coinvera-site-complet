import type { Transaction } from 'firebase-admin/firestore';
import { db } from '../firebase-admin';
import { shopRef } from './shop';
// Portefeuille de la boutique : un solde entier en monnaie locale + un journal en écriture unique (id fixe : un même événement ne s'applique qu'une fois).
export type Kind = 'order_paid' | 'withdraw' | 'withdraw_refund' | 'adjust' | 'whatsapp';
/** À appeler DANS une transaction, après avoir lu la boutique avec tx.get(shopRef). Retourne le nouveau solde. */
export function postWallet(tx: Transaction, uid: string, cur: string, balance: number, delta: number, id: string, kind: Kind, meta: Record<string, any> = {}) {
  const after = balance + delta; if (!Number.isInteger(delta) || after < 0) throw new Error('wallet_invalid');
  tx.update(shopRef(uid), { balance: after });
  tx.create(db.doc(`caisse_ledger/${id}`), { shopId: uid, kind, delta, cur, balanceAfter: after, at: Date.now(), ...meta }); return after;
}
