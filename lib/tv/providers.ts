// Connecteurs : Reloadly (cartes cadeaux et factures TV) et BudPay (TV au Nigeria), d'après leurs documentations officielles.
// Refus certain -> ProviderError ; issue inconnue (réseau, délai dépassé, erreur serveur) -> UnknownError : la commande reste en attente, jamais remboursée à l'aveugle.
import crypto from 'node:crypto';
import { warn } from '../log';
import { secretOf, type TvConfig } from './config';
export class ProviderError extends Error { constructor(public status: number, public code: string) { super(code); } }
export class UnknownError extends Error { constructor() { super('provider_unknown'); } }

async function call(url: string, init: RequestInit, tag: string): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(25_000) }); } catch { warn('tv.provider_network', { tag }); throw new UnknownError(); }
  const j = await r.json().catch(() => null);
  if (r.ok && j !== null) return j;
  warn('tv.provider_http', { tag, status: r.status, code: String(j?.errorCode ?? '') });   // jamais le corps de la réponse (il peut contenir des codes)
  if (r.status >= 400 && r.status < 500 && ![408, 409, 429].includes(r.status)) throw new ProviderError(r.status, String(j?.errorCode ?? j?.message ?? 'refused').slice(0, 120));
  throw new UnknownError();
}

const tokens = new Map<string, { t: string; exp: number }>();
export const _resetTokens = () => tokens.clear();
async function token(c: TvConfig, audience: string) {
  const key = c.reloadlyId + '|' + audience, hit = tokens.get(key); if (hit && hit.exp > Date.now()) return hit.t;
  let j: any;
  try { j = await call('https://auth.reloadly.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: c.reloadlyId, client_secret: secretOf(c.reloadlySecretEnc), grant_type: 'client_credentials', audience }) }, 'auth'); }
  catch { throw new ProviderError(401, 'auth_failed'); }   // sans jeton, rien n'a été commandé
  if (!j.access_token) throw new ProviderError(401, 'auth_failed');
  tokens.set(key, { t: j.access_token, exp: Date.now() + Math.max(60, Number(j.expires_in ?? 3600) - 120) * 1000 });
  return j.access_token as string;
}

const GIFT = 'https://giftcards.reloadly.com', UTIL = 'https://utilities.reloadly.com';
async function reloadly(c: TvConfig, base: string, path: string, body?: unknown) {
  const t = await token(c, base), accept = `application/com.reloadly.${base === GIFT ? 'giftcards' : 'utilities'}-v1+json`;
  return call(base + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${t}`, Accept: accept, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, path.split('?')[0]);
}
const list = (j: any): any[] => (Array.isArray(j) ? j : Array.isArray(j?.content) ? j.content : []);

export const giftcards = (c: TvConfig) => ({
  products: async (country: string) => list(await reloadly(c, GIFT, `/countries/${encodeURIComponent(country)}/products`)),
  product: (id: number) => reloadly(c, GIFT, `/products/${id}`),
  order: (body: unknown) => reloadly(c, GIFT, '/orders', body),
  cards: async (transactionId: string) => list(await reloadly(c, GIFT, `/orders/transactions/${encodeURIComponent(transactionId)}/cards`)),
  transaction: (id: string) => reloadly(c, GIFT, `/reports/transactions/${encodeURIComponent(id)}`),
  find: async (customIdentifier: string) => list(await reloadly(c, GIFT, `/reports/transactions?customIdentifier=${encodeURIComponent(customIdentifier)}`)).find(x => x?.customIdentifier === customIdentifier) ?? null,
  balance: () => reloadly(c, GIFT, '/accounts/balance'),
});

export const utilities = (c: TvConfig) => ({
  billers: async (country: string) => list(await reloadly(c, UTIL, `/billers?countryISOCode=${encodeURIComponent(country)}&type=TV_BILL_PAYMENT&size=200`)).filter(b => b?.countryCode === country && String(b?.type).startsWith('TV')),
  pay: (body: unknown) => reloadly(c, UTIL, '/pay', body),
  transaction: (id: string) => reloadly(c, UTIL, `/transactions/${encodeURIComponent(id)}`),
  find: async (referenceId: string) => list(await reloadly(c, UTIL, `/transactions?referenceId=${encodeURIComponent(referenceId)}`)).find(x => x?.transaction?.referenceId === referenceId) ?? null,
});

const BUD = 'https://api.budpay.com/api/v2/tv';
export const BUDPAY_OPERATORS = [{ id: 'DSTV', name: 'DStv' }, { id: 'GOTV', name: 'GOtv' }, { id: 'STARTIMES', name: 'StarTimes' }, { id: 'SHOWMAX', name: 'Showmax' }];
export const budpay = (c: TvConfig) => {
  const auth = () => ({ Authorization: `Bearer ${secretOf(c.budpaySecretEnc)}`, 'Content-Type': 'application/json' });
  return {
    packages: async (provider: string) => { const j = await call(`${BUD}/packages/${provider}`, { headers: auth() }, 'packages'); return (Array.isArray(j?.data) ? j.data : []) as any[]; },
    validate: async (provider: string, number: string) => {
      const j = await call(`${BUD}/validate`, { method: 'POST', headers: auth(), body: JSON.stringify({ provider, number }) }, 'validate');
      const name = String(j?.data?.Customer_Name ?? j?.data?.customer_name ?? '').trim();
      if (j?.success !== true || !name) throw new ProviderError(400, 'subscriber_invalid');
      return name.slice(0, 80);
    },
    /** La signature porte sur le corps exact envoyé (HMAC SHA-512, clé publique). */
    pay: async (b: { provider: string; number: string; code: string; reference: string }) => {
      const body = JSON.stringify(b), sig = crypto.createHmac('sha512', c.budpayPublic).update(body).digest('hex');
      const j = await call(`${BUD}/pay`, { method: 'POST', headers: { ...auth(), Encryption: sig }, body }, 'pay');
      if (j?.success === false) throw new ProviderError(400, String(j?.message ?? 'refused').slice(0, 120));
      if (j?.success !== true) throw new UnknownError();
      return j.data ?? {};
    },
  };
};
