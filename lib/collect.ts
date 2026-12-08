import { createInvoice, getInvoice, getProject, listPayments, ScarabPayError } from './scarabpay/client';
import { createCharge, getCharge } from './processor';
// Aiguillage des encaissements entre les prestataires. Le prestataire d'une NOUVELLE transaction est choisi par COLLECTION_PROVIDER (« processor » par défaut, « scarabpay » pour ScarabPay) ;
// une transaction existante reste lue auprès de SON prestataire, déduit de l'identifiant stocké dans processorChargeId (les factures ScarabPay commencent par « inv_ »).
// Les deux cohabitent donc sans migration : changer la variable n'affecte jamais les paiements déjà créés.
export type Provider = 'processor' | 'scarabpay';
export const wantedProvider = (): Provider => (process.env.COLLECTION_PROVIDER?.trim().toLowerCase() === 'scarabpay' ? 'scarabpay' : 'processor');
export const providerOf = (chargeId: string): Provider => (String(chargeId).startsWith('inv_') ? 'scarabpay' : 'processor');
export type Created = { id: string; checkoutUrl: string };
export type Read = { status: string; amount: number; fee: number };
const isCents = (n: number) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** Crée l'encaissement chez le prestataire. `txId` = identifiant de notre transaction (renvoyé par le prestataire pour retrouver le paiement). `amount` en USD. */
export async function createCollection(mode: 'test' | 'live', b: { txId: string; amount: number; title: string; customerEmail?: string }): Promise<Created> {
  if (wantedProvider() === 'processor') { const ch = await createCharge(mode, { amount: b.amount, title: b.title, customer_email: b.customerEmail, description: b.txId }); return { id: String(ch.id), checkoutUrl: ch.checkout_url }; }
  if (!isCents(b.amount)) throw new ScarabPayError('invalid_amount');   // le montant crédité doit être égal, au centime, à celui de la transaction
  const body = { amount: (Math.round(b.amount * 100) / 100).toFixed(2), order_id: b.txId, description: b.title.slice(0, 200), customer_ref: b.txId, customer_email: b.customerEmail };
  let inv; try { inv = await createInvoice(mode, body); } catch (e) { if (e instanceof ScarabPayError && (e.status === 0 || e.status === 502)) inv = await createInvoice(mode, body); else throw e; }   // même order_id : la nouvelle tentative ne crée jamais une seconde facture
  return { id: inv.id, checkoutUrl: inv.checkout_url };
}
/** Relit l'état réel d'un encaissement auprès de son prestataire. Pour ScarabPay « paid » : montant de la facture et frais exacts relevés sur le paiement on-chain (jamais estimés quand ils sont connus). */
export async function readCollection(mode: 'test' | 'live', chargeId: string, txId: string): Promise<Read> {
  if (providerOf(chargeId) === 'processor') { const ch = await getCharge(mode, chargeId); return { status: ch.status, amount: ch.amount, fee: ch.fee }; }
  const inv = await getInvoice(mode, chargeId);
  if (inv.status !== 'paid') return { status: inv.status, amount: Number(inv.amount), fee: 0 };
  if (inv.order_id !== txId) throw new ScarabPayError('order_mismatch');
  let fee: number | null = null;
  try { const ps = await listPayments(mode, { customer_ref: txId, per_page: 100 }); const mine = ps.data.filter(p => p.invoice_id === inv.id && Number(p.fee) >= 0 && /credit/i.test(p.status)); if (mine.length) fee = mine.reduce((a, p) => a + Math.round(Number(p.fee) * 1e6), 0) / 1e6; } catch { /* repli ci-dessous */ }
  if (fee === null) { const pct = (await getProject(mode)).fee_percent; fee = Math.ceil((Number(inv.amount) * 1e6 * pct) / 100) / 1e6; }   // repli : taux du projet, arrondi au-dessus
  return { status: 'paid', amount: Number(inv.amount), fee };
}
