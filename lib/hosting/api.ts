// Appels à l'API officielle (developers.hostinger.com) et à l'API mail (api.mail.hostinger.com). Serveur uniquement.
import { hostingConfig, tokenOf } from './config';
export class HostError extends Error { constructor(public status: number, public detail: string, public fields: string[] = []) { super('host_error'); } }
/** Issue inconnue (réseau, 5xx) : ne jamais supposer l'échec d'une opération payante. */
export class HostUnknown extends Error {}
async function call(base: string, token: string, method: string, path: string, body?: unknown, raw = false): Promise<any> {
  let r: Response;
  try { r = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, Accept: raw ? '*/*' : 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: AbortSignal.timeout(30_000) }); }
  catch (e) { throw new HostUnknown((e as Error).message); }
  if (r.status >= 500) throw new HostUnknown('http_' + r.status);
  if (!r.ok) { const j: any = await r.json().catch(() => ({})); throw new HostError(r.status, String(j.message ?? j.error ?? ''), Object.keys(j.errors ?? {})); }
  if (raw) return r;
  return r.status === 204 ? null : r.json().then((j: any) => (r.status === 202 ? { ...j, _accepted: true } : j)).catch(() => null);
}
export async function host(method: string, path: string, body?: unknown) { return call('https://developers.hostinger.com', tokenOf(await hostingConfig()), method, path, body); }
export const mailApi = (token: string, method: string, path: string, body?: unknown, raw = false) => call('https://api.mail.hostinger.com', token, method, '/api/v1' + path, body, raw);
export type CatalogItem = { id: string; name: string; category: string; prices: { id: string; name?: string; currency: string; price: number; first_period_price: number; period: number; period_unit: string }[] };
let cache: { at: number; items: CatalogItem[] } | null = null;
export async function catalog(fresh = false): Promise<CatalogItem[]> {
  if (!fresh && cache && Date.now() - cache.at < 10 * 60_000) return cache.items;
  const items = (await host('GET', '/api/billing/v1/catalog')) as CatalogItem[];
  cache = { at: Date.now(), items }; return items;
}
export async function priceItem(id: string) { for (const it of await catalog()) { const p = it.prices?.find(x => x.id === id); if (p && p.currency === 'USD') return p; } return null; }
