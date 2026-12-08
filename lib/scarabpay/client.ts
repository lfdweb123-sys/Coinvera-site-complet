import crypto from 'node:crypto';
import { error, info } from '../log';
// API d'encaissement crypto ScarabPay (https://scarabpay.com/pay/api/v1) : factures, adresses statiques, paiements, compte, webhooks signés. Serveur uniquement.
// Distinct de lib/scarab (API cartes). Clés : SCARABPAY_API_KEY (sk_live_…, vrais paiements) et SCARABPAY_TEST_API_KEY (sk_test_…, sandbox : rien n'est débité ni crédité). Webhooks : SCARABPAY_WEBHOOK_SECRET.
// Montants : chaînes USD à deux décimales ("20.00"). Réponses : { data } (+ meta pour les listes). Limite : 60 requêtes / minute / clé : on s'appuie sur les webhooks, jamais sur des interrogations en boucle.
export const BASE = 'https://scarabpay.com/pay/api/v1';
export type Mode = 'test' | 'live';
export class ScarabPayError extends Error {
  constructor(public code: string, public status = 0, public fields?: Record<string, string[]>) { super(code); }
  /** Échec avant toute exécution par ScarabPay (clé, validation, limites…) ou sûr à rejouer (502 : « réessayez avec le même order_id »). */
  get retryable() { return this.status === 0 || this.status === 429 || this.status === 502 || this.status === 503; }
}
const key = (mode: Mode) => {
  const k = (mode === 'live' ? process.env.SCARABPAY_API_KEY : process.env.SCARABPAY_TEST_API_KEY)?.trim().replace(/^["']|["']$/g, '').trim();
  if (!k) throw new ScarabPayError('scarabpay_not_configured');
  if (!k.startsWith(mode === 'live' ? 'sk_live_' : 'sk_test_')) throw new ScarabPayError('scarabpay_key_mode_mismatch');   // une clé de test ne doit jamais encaisser en live, ni l'inverse
  return k;
};
export const scarabpayConfigured = (mode: Mode = 'live') => { try { key(mode); return true; } catch { return false; } };

type Q = Record<string, string | number | undefined>;
async function call<T = any>(mode: Mode, method: 'GET' | 'POST', path: string, o: { query?: Q; body?: unknown } = {}): Promise<T> {
  const u = new URL(BASE + path); for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
  const t0 = Date.now(); let r: Response;
  try { r = await fetch(u, { method, headers: { Authorization: `Bearer ${key(mode)}`, Accept: 'application/json', ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: o.body !== undefined ? JSON.stringify(o.body) : undefined, signal: AbortSignal.timeout(15_000), cache: 'no-store', redirect: 'manual' }); }
  catch (e) { if (e instanceof ScarabPayError) throw e; error('scarabpay.network_error', { path, method, mode, ms: Date.now() - t0, message: (e as Error).message }); throw new ScarabPayError('network_error'); }
  const text = await r.text().catch(() => ''); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { j = null; }
  if (r.status < 200 || r.status > 299) { const code = String(j?.error?.code ?? 'http_' + r.status); error('scarabpay.http_error', { path, method, mode, status: r.status, code, ms: Date.now() - t0 }); throw new ScarabPayError(code, r.status, j?.error?.fields); }
  if (!j || typeof j !== 'object' || !('data' in j)) throw new ScarabPayError('invalid_response', r.status);
  info('scarabpay.ok', { path, method, mode, status: r.status, ms: Date.now() - t0 });
  return (o.query || path.includes('/invoices') || path.includes('/payments') || path.includes('/static-addresses')) && j.meta ? ({ data: j.data, meta: j.meta, status: r.status } as any) : j.data;
}
export type InvoiceStatus = 'pending' | 'paid' | 'underpaid' | 'expired' | 'late' | 'cancelled';
export type Invoice = { id: string; order_id: string; status: InvoiceStatus; amount: string; currency: string; paid_amount: string; description: string | null; customer_ref: string | null; method: string | null; coin: string | null; network: string | null;
  address: string | null; memo: string | null; memo_required: boolean; memo_warning: string | null; coin_amount: string | null; checkout_url: string; sandbox: boolean; expires_at: string; paid_at: string | null; created_at: string };
export type Payment = { id: string; invoice_id: string; order_id: string; customer_ref: string | null; coin: string; network: string; coin_amount: string; amount: string; fee: string; net: string; tx_hash: string; status: string; created_at: string };
export type StaticAddress = { customer_ref: string; network: string; address: string; memo: string | null; total_received: string; last_deposit_at: string | null; created_at: string };
export type Page<T> = { data: T[]; meta: { page: number; pages: number; total: number } };
const enc = (s: string) => encodeURIComponent(s);
// ---- Factures
/** amount : USD, de 1 à 100000, deux décimales. order_id : lettres, chiffres et _ - : . (100 max.) ; le MÊME order_id renvoie la même facture (rejouable sans risque). Expire au bout de 30 minutes. */
export const createInvoice = (mode: Mode, b: { amount: string; order_id: string; description?: string; customer_ref?: string; customer_email?: string; return_url?: string; method?: string; metadata?: Record<string, string> }) => call<Invoice>(mode, 'POST', '/invoices', { body: b });
export const getInvoice = (mode: Mode, idOrOrderId: string) => call<Invoice>(mode, 'GET', `/invoices/${enc(idOrOrderId)}`);
export const listInvoices = (mode: Mode, q: { status?: InvoiceStatus; order_id?: string; page?: number; per_page?: number } = {}) => call<any>(mode, 'GET', '/invoices', { query: q }) as Promise<Page<Invoice>>;
/** Arrête une facture en attente. Les paiements déjà reçus sont tout de même traités. */
export const cancelInvoice = (mode: Mode, id: string) => call<Invoice>(mode, 'POST', `/invoices/${enc(id)}/cancel`);
/** Sandbox uniquement : « full » règle la facture, « partial » la rend sous-payée. */
export const simulatePayment = (id: string, mode: 'full' | 'partial' = 'full') => call<Invoice>('test', 'POST', `/invoices/${enc(id)}/simulate`, { body: { mode } });
// ---- Adresses statiques (live uniquement)
export const getOrCreateStaticAddress = (b: { customer_ref: string; method: string }) => call<StaticAddress>('live', 'POST', '/static-addresses', { body: b });
export const listStaticAddresses = (q: { customer_ref?: string; page?: number; per_page?: number } = {}) => call<any>('live', 'GET', '/static-addresses', { query: q }) as Promise<Page<StaticAddress>>;
// ---- Paiements, compte
export const listPayments = (mode: Mode, q: { customer_ref?: string; page?: number; per_page?: number } = {}) => call<any>(mode, 'GET', '/payments', { query: q }) as Promise<Page<Payment>>;
export const getProject = (mode: Mode) => call<{ project: string; name: string; type: string; target: string; status: string; environment: string; fee_percent: number }>(mode, 'GET', '/me');
export const listCurrencies = (mode: Mode) => call<{ method: string; coin: string; network: string; label: string }[]>(mode, 'GET', '/currencies');
export const getBalance = (mode: Mode) => call<{ currency: string; available: string }>(mode, 'GET', '/balance');

// ---- Webhooks : en-tête X-ScarabPay-Signature = « t=<unix>,v1=<hex> » ; v1 = HMAC-SHA256 de « t.corps » avec le secret ; corps BRUT exactement tel que reçu ; horodatage de plus de 5 minutes refusé.
export const WEBHOOK_EVENTS = ['invoice.paid', 'invoice.underpaid', 'invoice.expired', 'invoice.late', 'invoice.updated', 'deposit.received', 'address.idle', 'address.unbound', 'payout.sent', 'project.suspended', 'ping'] as const;
export function verifyWebhookSignature(raw: string, header: string | null, secret: string, nowMs = Date.now()): boolean {
  if (!header || !secret) return false;
  const p: Record<string, string> = {}; for (const part of header.split(',')) { const i = part.indexOf('='); if (i > 0) p[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  const t = Number(p.t); if (!Number.isFinite(t) || !/^[0-9a-f]{64}$/i.test(p.v1 ?? '') || Math.abs(nowMs / 1000 - t) > 300) return false;
  const exp = crypto.createHmac('sha256', secret).update(`${p.t}.${raw}`).digest(), got = Buffer.from(p.v1, 'hex');
  return exp.length === got.length && crypto.timingSafeEqual(exp, got);
}
