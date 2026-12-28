// Appels aux fournisseurs, d'après leurs spécifications officielles (twilio-oai, SDK ClickSend v3). Serveur uniquement.
import { CommsConfig, secretOf } from './config';
import { warn } from '../log';
export type Provider = 'twilio' | 'clicksend';
export class ProviderError extends Error { constructor(public status: number, public code: string, public detail = '') { super(code); } }
/** Issue inconnue (délai dépassé, erreur serveur) : l'opération a peut-être eu lieu, les fonds restent réservés. */
export class ProviderUnknown extends Error {}
async function http(url: string, init: RequestInit, provider: Provider): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), cache: 'no-store' }); } catch (e) { throw new ProviderUnknown((e as Error).message); }
  const text = await r.text(); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { /* corps non JSON */ }
  if (r.status >= 500) throw new ProviderUnknown(`${provider}_${r.status}`);
  if (!r.ok) { const code = String(j?.code ?? j?.response_code ?? r.status); warn('comms.provider_refused', { provider, status: r.status, code }); throw new ProviderError(r.status, code, String(j?.message ?? j?.response_msg ?? '').slice(0, 300)); }
  return j ?? {};
}
const basic = (u: string, p: string) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
// ───── Twilio ─────
export function twilio(c: CommsConfig) {
  const auth = basic(c.twilioSid, secretOf(c.twilioTokenEnc)), acct = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.twilioSid)}`;
  const get = (url: string) => http(url, { headers: { Authorization: auth } }, 'twilio');
  const form = (url: string, body: Record<string, string>) => http(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }, 'twilio');
  const json = (url: string, body: unknown) => http(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 'twilio');
  return {
    balance: () => get(`${acct}/Balance.json`),
    available: (country: string, type: 'Local' | 'Mobile' | 'TollFree') => get(`${acct}/AvailablePhoneNumbers/${country}/${type}.json?SmsEnabled=true&PageSize=20`),
    numberPricing: (country: string) => get(`https://pricing.twilio.com/v1/PhoneNumbers/Countries/${country}`),
    smsPricing: (country: string) => get(`https://pricing.twilio.com/v1/Messaging/Countries/${country}`),
    lookup: (phone: string) => get(`https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(phone)}`),
    buy: (b: Record<string, string>) => form(`${acct}/IncomingPhoneNumbers.json`, b),
    owned: (phone: string) => get(`${acct}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phone)}`),
    release: (sid: string) => http(`${acct}/IncomingPhoneNumbers/${encodeURIComponent(sid)}.json`, { method: 'DELETE', headers: { Authorization: auth } }, 'twilio'),
    send: (b: Record<string, string>) => form(`${acct}/Messages.json`, b),
    recent: (to: string) => get(`${acct}/Messages.json?To=${encodeURIComponent(to)}&PageSize=20`),
    createContent: (b: unknown) => json('https://content.twilio.com/v1/Content', b),
    submitTemplate: (sid: string, b: unknown) => json(`https://content.twilio.com/v1/Content/${encodeURIComponent(sid)}/ApprovalRequests/whatsapp`, b),
    approval: (sid: string) => get(`https://content.twilio.com/v1/Content/${encodeURIComponent(sid)}/ApprovalRequests`),
  };
}
// ───── ClickSend ─────
export function clicksend(c: CommsConfig) {
  const auth = basic(c.clicksendUser, secretOf(c.clicksendKeyEnc)), base = 'https://rest.clicksend.com/v3';
  const call = (method: string, path: string, body?: unknown) => http(base + path, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, 'clicksend');
  return {
    account: () => call('GET', '/account'),
    price: (messages: unknown[]) => call('POST', '/sms/price', { messages }),
    send: (messages: unknown[]) => call('POST', '/sms/send', { messages }),
    search: (country: string) => call('GET', `/numbers/search/${country}?limit=20`),
    buy: (number: string) => call('POST', `/numbers/buy/${encodeURIComponent(number)}`, { dedicated_number: number, type: 'sms' }),
    owned: () => call('GET', '/numbers?limit=100'),
    inboundRule: (url: string, number: string) => call('POST', '/automations/sms/inbound', { dedicated_number: number, rule_name: `Coinvera ${number}`, message_search_type: 0, message_search_term: '', action: 'URL', action_address: url, enabled: 1, webhook_type: 'post' }),
    receiptRule: (url: string) => call('POST', '/automations/sms/receipts', { rule_name: 'Coinvera receipts', match_type: 0, action: 'URL', action_address: url, enabled: 1 }),
    inboundRules: () => call('GET', '/automations/sms/inbound'),
    receiptRules: () => call('GET', '/automations/sms/receipts'),
  };
}
