// Portefeuille : réservation avant l'appel au fournisseur, puis débit définitif (succès) ou retour des fonds (échec). Écritures en partie double, idempotentes par identifiant.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal, Line } from '../ledger';
/** Portefeuille d'un service (comptes `<kind>_reserved`, écritures `<p>_…`). */
export function holds(kind: string, p: string) {
  const acct = (uid: string, a: string) => `merchant:${uid}:${a}`;
  async function reserve(uid: string, id: string, units: number, ref: FirebaseFirestore.DocumentReference, data: Record<string, unknown>) {
    return db.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) return false;   // même référence = même opération (double clic, rejeu) : jamais deux débits
      const bal = await readBal(tx, uid); if (units > bal.available) throw new HttpError(409, 'insufficient_balance');
      postEntry(tx, `${p}_reserve_${id}`, uid, `${kind}_reserve`, [{ account: acct(uid, 'available'), dir: 'debit', amount: units }, { account: acct(uid, `${kind}_reserved`), dir: 'credit', amount: units }], { orderId: id });
      writeBal(tx, uid, { ...bal, available: bal.available - units, [`${kind}_reserved`]: (bal[`${kind}_reserved`] ?? 0) + units });
      tx.create(ref, { ...data, merchantId: uid, chargeUnits: units, money: 'reserved', createdAtMs: Date.now() });
      return true;
    });
  }
  /** Termine une réservation : succès (coût fournisseur + marge) ou retour intégral. Sans effet si déjà terminée. */
  async function finish(id: string, ref: FirebaseFirestore.DocumentReference, ok: boolean, patch: Record<string, unknown> = {}) {
    return db.runTransaction(async tx => {
      const o = (await tx.get(ref)).data(); if (!o || o.money !== 'reserved') return false;
      const uid = o.merchantId as string, c = o.chargeUnits as number, cost = Math.min(c, Math.max(0, o.costUnits ?? c)), bal = await readBal(tx, uid);
      const lines: Line[] = [{ account: acct(uid, `${kind}_reserved`), dir: 'debit', amount: c }];
      if (ok) { lines.push({ account: 'central:funds', dir: 'credit', amount: cost }); if (c > cost) lines.push({ account: 'platform:revenue', dir: 'credit', amount: c - cost }); }
      else lines.push({ account: acct(uid, 'available'), dir: 'credit', amount: c });
      postEntry(tx, `${p}_${ok ? 'done' : 'release'}_${id}`, uid, `${kind}_${ok ? 'done' : 'release'}`, lines, { orderId: id });
      writeBal(tx, uid, { ...bal, [`${kind}_reserved`]: (bal[`${kind}_reserved`] ?? 0) - c, ...(ok ? { [`${kind}_spent`]: (bal[`${kind}_spent`] ?? 0) + c } : { available: bal.available + c }) });
      tx.update(ref, { ...patch, money: ok ? 'charged' : 'released' });
      return true;
    });
  }
  /** Remboursement d'un message que le fournisseur n'a finalement pas facturé (statut « failed »). */
  async function refund(id: string, ref: FirebaseFirestore.DocumentReference) {
    return db.runTransaction(async tx => {
      const o = (await tx.get(ref)).data(); if (!o || o.money !== 'charged') return false;
      const uid = o.merchantId as string, c = o.chargeUnits as number, cost = Math.min(c, Math.max(0, o.costUnits ?? c)), bal = await readBal(tx, uid);
      const lines: Line[] = [{ account: 'central:funds', dir: 'debit', amount: cost }, { account: acct(uid, 'available'), dir: 'credit', amount: c }];
      if (c > cost) lines.push({ account: 'platform:revenue', dir: 'debit', amount: c - cost });
      postEntry(tx, `${p}_refund_${id}`, uid, `${kind}_refund`, lines, { orderId: id });
      writeBal(tx, uid, { ...bal, available: bal.available + c, [`${kind}_spent`]: Math.max(0, (bal[`${kind}_spent`] ?? 0) - c) });
      tx.update(ref, { money: 'refunded' });
      return true;
    });
  }
  return { reserve, finish, refund };
}
export const { reserve, finish, refund } = holds('comms', 'cm');
