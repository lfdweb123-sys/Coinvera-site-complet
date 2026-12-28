import { createInvoice, getInvoice, getProject, listPayments, ScarabPayError } from './scarabpay/client';
import { createCharge, getCharge } from './processor';
import { createGatewayPayment, gatewayKey, gatewayStatus, getGatewayPayment, readGatewayPayment } from './cryptoinfra-pay';
import { db } from './firebase-admin';
import { settlePayment } from './settle';
import { toUnits } from './money';
// Aiguillage des encaissements entre les prestataires. Le prestataire d'une NOUVELLE transaction : ScarabPay dès que sa clé API est renseignée (rien à activer), sinon le prestataire historique ;
// COLLECTION_PROVIDER=processor force l'ancien prestataire, COLLECTION_PROVIDER=scarabpay force ScarabPay ;
// une transaction existante reste lue auprès de SON prestataire, déduit de l'identifiant stocké dans processorChargeId (les factures ScarabPay commencent par « inv_ »).
// Les deux cohabitent donc sans migration : changer la variable n'affecte jamais les paiements déjà créés.
export type Provider = 'processor' | 'scarabpay' | 'cryptoinfra';
// Les paiements d'essai (mode « test » des marchands) restent chez le prestataire historique : ScarabPay n'encaisse qu'en production.
export const wantedProvider = (mode: 'test' | 'live' = 'live'): Provider => {
  if (mode === 'test') return 'processor';
  const v = process.env.COLLECTION_PROVIDER?.trim().toLowerCase(); if (v === 'processor' || v === 'scarabpay') return v;
  return process.env.SCARABPAY_API_KEY?.trim() ? 'scarabpay' : 'processor';
};
export const providerOf = (chargeId: string): Provider => (String(chargeId).startsWith('inv_') ? 'scarabpay' : String(chargeId).startsWith('ci_') ? 'cryptoinfra' : 'processor');
/** Moyens de paiement offerts au client : « card » (prestataire historique), « crypto » (ScarabPay) et « crypto2 » (CryptoInfra). Ils sont proposés dès qu'ils sont configurés ; c'est le client qui choisit.
 *  Essais gratuits (mode test) : carte seulement. COLLECTION_PROVIDER=processor / scarabpay masque les autres moyens (interrupteur d'urgence facultatif). Crypto : montant de 1 $ minimum, au centime près. */
export type Method = 'card' | 'crypto' | 'crypto2';
export const methodProvider = (m: Method): Provider => (m === 'crypto' ? 'scarabpay' : m === 'crypto2' ? 'cryptoinfra' : 'processor');
export function methodsFor(mode: 'test' | 'live', amountUsd: number): Method[] {
  const only = process.env.COLLECTION_PROVIDER?.trim().toLowerCase(), out: Method[] = [];
  const cardOk = !!process.env.PROCESSOR_BASE_URL?.trim() && !!(mode === 'live' ? process.env.PROCESSOR_API_KEY : process.env.PROCESSOR_TEST_API_KEY)?.trim();
  if (cardOk && only !== 'scarabpay') out.push('card');
  const cryptoOk = mode === 'live' && amountUsd >= 1 && isCents(amountUsd);
  if (cryptoOk && !!process.env.SCARABPAY_API_KEY?.trim() && only !== 'processor') out.push('crypto');
  if (cryptoOk && !!gatewayKey() && only !== 'processor' && only !== 'scarabpay') out.push('crypto2');
  return out;
}
/** Comme methodsFor, mais sans le second guichet crypto si la passerelle ne répond pas avec la clé actuelle. */
export async function availableMethods(mode: 'test' | 'live', amountUsd: number): Promise<Method[]> {
  const all = methodsFor(mode, amountUsd); return all.includes('crypto2') && !(await gatewayStatus()).ok ? all.filter(m => m !== 'crypto2') : all;
}
export type Created = { id: string; checkoutUrl: string };
/** `expected` : présent quand le client a payé MOINS que prévu (paiement incomplet figé) ; `amount` est alors ce qui a réellement été reçu. */
export type Read = { status: string; amount: number; fee: number; expected?: number; via?: 'scarabpay' | 'cryptoinfra' };
const isCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** Crée l'encaissement chez le prestataire. `txId` = identifiant de notre transaction (renvoyé par le prestataire pour retrouver le paiement). `amount` en USD. */
export async function createCollection(mode: 'test' | 'live', b: { txId: string; amount: number; title: string; customerEmail?: string; method?: Method }): Promise<Created> {
  const provider = b.method ? methodProvider(b.method) : wantedProvider(mode);
  if (provider === 'processor') { const ch = await createCharge(mode, { amount: b.amount, title: b.title, customer_email: b.customerEmail, description: b.txId }); return { id: String(ch.id), checkoutUrl: ch.checkout_url }; }
  if (!isCents(b.amount)) throw new ScarabPayError('invalid_amount');   // le montant crédité doit être égal, au centime, à celui de la transaction
  if (provider === 'cryptoinfra') { const p = await createGatewayPayment({ orderId: b.txId, amount: (Math.round(b.amount * 100) / 100).toFixed(2), description: b.title, customerEmail: b.customerEmail }); return { id: 'ci_' + p.id, checkoutUrl: p.checkoutUrl }; }
  const body = { amount: (Math.round(b.amount * 100) / 100).toFixed(2), order_id: b.txId, description: b.title.slice(0, 200), customer_ref: b.txId, customer_email: b.customerEmail };
  let inv; try { inv = await createInvoice('live', body); } catch (e) { if (e instanceof ScarabPayError && (e.status === 0 || e.status === 502)) inv = await createInvoice('live', body); else throw e; }   // même order_id : la nouvelle tentative ne crée jamais une seconde facture
  return { id: inv.id, checkoutUrl: inv.checkout_url };
}
/** Relit l'état réel d'un encaissement auprès de son prestataire. Pour ScarabPay « paid » : montant de la facture et frais exacts relevés sur le paiement on-chain (jamais estimés quand ils sont connus). */
export async function readCollection(mode: 'test' | 'live', chargeId: string, txId: string): Promise<Read> {
  if (providerOf(chargeId) === 'processor') { const ch = await getCharge(mode, chargeId); return { status: ch.status, amount: ch.amount, fee: ch.fee }; }
  if (providerOf(chargeId) === 'cryptoinfra') {
    const p = await getGatewayPayment(chargeId.slice(3)); if (String(p?.order_id) !== txId) throw new ScarabPayError('order_mismatch');
    const due = Number((await db.doc(`transactions/${txId}`).get()).data()?.expectedAmount ?? 0) / 1e6 || Number(p.amount);
    if (Math.abs(Number(p.amount) - due) > 1e-6) throw new ScarabPayError('order_mismatch');
    return { ...readGatewayPayment(p, due), via: 'cryptoinfra' };
  }
  const inv = await getInvoice('live', chargeId);
  const due = Number(inv.amount), got = Number(inv.paid_amount) || 0;
  // « paid » = payé en totalité. « late » (reçu après expiration) avec le montant complet = argent bien reçu : crédité sans intervention. « underpaid » ou « late » incomplet : crédité du montant réellement reçu
  // seulement une fois la facture expirée (jusque-là le client peut encore compléter), jamais au-delà de ce qui est reçu.
  const expired = Date.parse(inv.expires_at) < Date.now();
  const full = inv.status === 'paid' || (inv.status === 'late' && got >= due);
  const partial = !full && (inv.status === 'underpaid' || inv.status === 'late') && got > 0 && got < due && expired;
  if (!full && !partial) return { status: inv.status, amount: due, fee: 0 };
  if (inv.order_id !== txId) throw new ScarabPayError('order_mismatch');
  const amount = full ? due : got;
  let fee: number | null = null;
  try { const ps = await listPayments('live', { customer_ref: txId, per_page: 100 }); const mine = ps.data.filter(p => p.invoice_id === inv.id && Number(p.fee) >= 0 && /credit/i.test(p.status)); if (mine.length) fee = mine.reduce((a, p) => a + Math.round(Number(p.fee) * 1e6), 0) / 1e6; } catch { /* repli ci-dessous */ }
  if (fee === null) { const pct = (await getProject('live')).fee_percent; fee = Math.ceil((amount * 1e6 * pct) / 100) / 1e6; }   // repli : taux du projet, arrondi au-dessus
  return partial ? { status: 'paid', amount, fee, expected: due, via: 'scarabpay' } : { status: 'paid', amount, fee, via: 'scarabpay' };
}
/** Crédite le marchand à partir d'une lecture `readCollection`. Paiement incomplet : le montant de la transaction est abaissé à ce qui a été reçu (jamais relevé) avant le crédit, qui reste idempotent. */
export async function settleCollection(txId: string, ch: Read): Promise<{ partial: boolean }> {
  const partial = ch.expected !== undefined && ch.amount < ch.expected;
  if (partial) {
    const ref = db.doc(`transactions/${txId}`); const t = (await ref.get()).data(); const got = toUnits(ch.amount);
    if (t && t.status !== 'confirmed' && got > 0 && got < t.amount) await ref.update({ amount: got, expectedAmount: t.amount, partial: true });
  }
  await settlePayment(txId, ch, ch.via); return { partial };   // paiement crypto ScarabPay : commission du site réduite (1 % + 0,5 % ScarabPay = 1,5 % au total)
}
