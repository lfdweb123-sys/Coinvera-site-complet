// VPN : API revendeur WLVPN (module officiel). IP fixes : API revendeur ISP d'IPRoyal (docs.iproyal.com).
// Refus certain -> ProviderError ; issue inconnue -> UnknownError (les fonds restent réservés).
import { warn } from '../log';
import { secretOf, type SubsConfig } from './config';
export class ProviderError extends Error { constructor(public status: number, public code: string) { super(code); } }
export class UnknownError extends Error { constructor() { super('provider_unknown'); } }
async function call(url: string, init: RequestInit, tag: string): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(25_000) }); } catch { warn('subs.provider_network', { tag }); throw new UnknownError(); }
  const j = await r.json().catch(() => null);
  if (r.ok && j !== null) return j;
  warn('subs.provider_http', { tag, status: r.status });   // jamais le corps (il peut contenir des identifiants)
  if (r.status >= 400 && r.status < 500 && ![408, 409, 429].includes(r.status)) throw new ProviderError(r.status, 'refused');
  throw new UnknownError();
}
export type VpnAction = 'suspend' | 'unsuspend' | 'terminate' | 'renew' | 'password';
export const vpn = (c: SubsConfig) => {
  const send = async (method: 'POST' | 'PUT', path: string, body: unknown, tag: string) => {
    const j = await call('https://api.wlvpn.com/v2/' + path, { method, headers: { Authorization: 'Basic ' + Buffer.from('api-key:' + secretOf(c.vpnKeyEnc)).toString('base64'), 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }, tag);
    if (Number(j?.api_status) === 1) return j;
    if (j?.api_status !== undefined) throw new ProviderError(400, 'refused');
    throw new UnknownError();
  };
  return {
    create: (username: string, password: string) => send('POST', 'customers', { cust_user_id: username, cust_password: password, acct_group_id: c.vpnGroupId }, 'create'),
    update: (username: string, action: VpnAction, password?: string) => send('PUT', `customers/${encodeURIComponent(username)}/update`, { action, ...(password ? { cust_password: password } : {}) }, action),
  };
};
export const isp = (c: SubsConfig) => {
  const req = (path: string, body?: unknown) => call('https://apid.iproyal.com/v1/reseller' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Access-Token': secretOf(c.ipTokenEnc), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }, path.split('?')[0].replace(/\d+/g, 'n'));
  return {
    products: async () => { const j = await req('/products'); return (Array.isArray(j?.data) ? j.data : []) as any[]; },
    pricing: (q: Record<string, string>) => req('/orders/calculate-pricing?' + new URLSearchParams(q)),
    order: (body: unknown) => req('/orders', body),
    get: (id: string) => req(`/orders/${encodeURIComponent(id)}`),
    extend: (id: string, planId: number) => req(`/orders/${encodeURIComponent(id)}/extend`, { product_plan_id: planId }),
  };
};
