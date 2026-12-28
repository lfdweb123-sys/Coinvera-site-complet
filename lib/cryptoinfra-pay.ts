// Passerelle de paiement CryptoInfra (second guichet crypto). Serveur uniquement.
// La clé est CRYPTOINFRA_GATEWAY_API_KEY si elle existe, sinon la clé CryptoInfra des cartes. Le secret de signature est lu par l'API : aucun réglage à la main.
// Le moyen n'est proposé au client que si la passerelle répond réellement avec cette clé (jamais de bouton qui échoue).
import crypto from 'node:crypto';
import { ci, CiError, CiUnknown } from './cards/cryptoinfra';
import { warn } from './log';
import { SITE } from './site';
export const gatewayKey = () => process.env.CRYPTOINFRA_GATEWAY_API_KEY?.trim() || process.env.CRYPTOINFRA_API_KEY?.trim() || '';
const call = async (method: 'GET' | 'POST', path: string, body?: unknown) => { const d = (await ci(method, path, { body, key: gatewayKey() })).data; return d?.payment ?? d; };
type Status = { ok: boolean; secret: string; code: string; until: number; key: string };
let cache: Status | null = null;
export async function gatewayStatus(): Promise<{ ok: boolean; secret: string; code: string }> {
  const key = gatewayKey(); if (!key) return { ok: false, secret: '', code: 'no_key' };
  if (cache && cache.key === key && cache.until > Date.now()) return cache;
  try { const d = await call('GET', '/v1/payments/settings'); const secret = String(d?.callback_secret ?? d?.settings?.callback_secret ?? '');
    cache = { ok: true, secret, code: '', until: Date.now() + 600_000, key }; }
  catch (e) { const code = String((e as CiError).code ?? (e as Error).message); warn('pay.cryptoinfra_unavailable', { code }); cache = { ok: false, secret: '', code, until: Date.now() + 120_000, key }; }
  return cache;
}
export const resetGatewayCache = () => { cache = null; };
export async function createGatewayPayment(b: { orderId: string; amount: string; description: string; customerEmail?: string }) {
  const body = { order_id: b.orderId, amount: b.amount, description: b.description.slice(0, 200), customer_email: b.customerEmail, callback_url: `${SITE}/api/webhooks/cryptoinfra`, return_url: `${SITE}/pay/retour`, ttl_seconds: 3600 };
  let p; try { p = await call('POST', '/v1/payments', body); } catch (e) { if (!(e instanceof CiUnknown)) throw e; p = await call('POST', '/v1/payments', body); }   // même order_id : jamais un second paiement
  if (!p?.id || !/^https:\/\//.test(String(p.checkout_url ?? ''))) throw new CiError(502, 'gateway_bad_response');
  return { id: String(p.id), checkoutUrl: String(p.checkout_url) };
}
export const getGatewayPayment = (id: string) => call('GET', '/v1/payments/' + encodeURIComponent(id));
export function verifyGatewaySignature(raw: string, given: string | null, secret: string) {
  if (!secret || !given || !/^[a-f0-9]{64}$/i.test(given)) return false;
  return crypto.timingSafeEqual(Buffer.from(given.toLowerCase(), 'hex'), crypto.createHmac('sha256', secret).update(raw).digest());
}
/** Montant réellement reçu, en proportion du prix (les montants du prestataire sont en unités de la crypto). On ne crédite jamais plus que le prix. */
export function readGatewayPayment(p: any, due: number): { status: string; amount: number; fee: number; expected?: number } {
  const status = String(p?.status ?? 'pending');
  if (!['paid', 'overpaid', 'underpaid', 'expired_paid'].includes(status)) return { status, amount: due, fee: 0 };
  const price = Number(p.payer_amount) || 0, got = Math.max(Number(p.paid_amount) || 0, Number(p.paid_late_amount) || 0), credited = Number(p.credited_amount) || 0;
  if (!(credited > 0)) return { status: 'pending', amount: due, fee: 0 };   // rien n'est encore arrivé sur notre solde (fonds retenus au contrôle, par exemple)
  const full = status === 'paid' || status === 'overpaid' || (price > 0 && got >= price);
  if (!full && !(price > 0 && got > 0)) return { status, amount: due, fee: 0 };
  const amount = full ? due : Math.floor((due * got * 1e6) / price) / 1e6;
  const rate = got > 0 && credited <= got && 1 - credited / got <= 0.05 ? 1 - credited / got : 0.005;   // frais de dépôt réels, sinon 0,5 %
  const fee = Math.ceil(amount * rate * 1e6 - 1e-6) / 1e6;
  return full ? { status: 'paid', amount, fee } : { status: 'paid', amount, fee, expected: due };
}
