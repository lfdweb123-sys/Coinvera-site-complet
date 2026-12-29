// Appels aux fournisseurs, d'après leurs spécifications officielles (twilio-oai, SDK ClickSend v3). Serveur uniquement.
import { CommsConfig, secretOf } from './config';
import { warn } from '../log';
export type Provider = 'twilio' | 'clicksend';
export class ProviderError extends Error { constructor(public status: number, public code: string, public detail = '') { super(code); } }
/** Issue inconnue (délai dépassé, erreur serveur) : l'opération a peut-être eu lieu, les fonds restent réservés. */
export class ProviderUnknown extends Error {}
async function http(url: string, init: RequestInit, provider: Provider): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(init.body instanceof FormData ? 60_000 : 20_000), cache: 'no-store' }); } catch (e) { throw new ProviderUnknown((e as Error).message); }
  const text = await r.text(); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { /* corps non JSON */ }
  if (r.status >= 500) throw new ProviderUnknown(`${provider}_${r.status}`);
  if (!r.ok) { const code = String(j?.code ?? j?.response_code ?? r.status); warn('comms.provider_refused', { provider, status: r.status, code }); throw new ProviderError(r.status, code, String(j?.message ?? j?.response_msg ?? '').slice(0, 300)); }
  return j ?? {};
}
const basic = (u: string, p: string) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
// ───── Twilio ─────
export type SubAccount = { sid: string; tokenEnc: string };
export function twilio(c: CommsConfig, sub?: SubAccount) {
  const sid = sub?.sid ?? c.twilioSid, auth = basic(sid, secretOf(sub?.tokenEnc ?? c.twilioTokenEnc)), acct = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}`;
  const get = (url: string) => http(url, { headers: { Authorization: auth } }, 'twilio');
  const form = (url: string, body: Record<string, string>) => http(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }, 'twilio');
  const json = (url: string, body: unknown) => http(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 'twilio');
  const reg = 'https://numbers.twilio.com/v2/RegulatoryCompliance';
  const del = (url: string) => http(url, { method: 'DELETE', headers: { Authorization: auth } }, 'twilio');
  const enc_ = encodeURIComponent;
  return {
    balance: () => get(`${acct}/Balance.json`),
    countries: () => get(`${acct}/AvailablePhoneNumbers.json?PageSize=300`),
    available: (country: string, type: 'Local' | 'Mobile' | 'TollFree' | 'National', filter: { contains?: string; areaCode?: string } = {}) =>
      get(`${acct}/AvailablePhoneNumbers/${country}/${type}.json?${new URLSearchParams({ SmsEnabled: 'true', PageSize: '30', ...(filter.contains ? { Contains: filter.contains } : {}), ...(filter.areaCode ? { AreaCode: filter.areaCode } : {}) })}`),
    // Conformité réglementaire (dossiers d'identité et d'adresse)
    regulations: (country: string, numberType: string) => get(`${reg}/Regulations?IsoCountry=${country}&NumberType=${enc_(numberType)}&IncludeConstraints=true&PageSize=50`),
    createAddress: (b: Record<string, string>) => form(`${acct}/Addresses.json`, b),
    createEndUser: (b: Record<string, string>) => form(`${reg}/EndUsers`, b),
    createBundle: (b: Record<string, string>) => form(`${reg}/Bundles`, b),
    bundle: (sid: string) => get(`${reg}/Bundles/${enc_(sid)}`),
    updateBundle: (sid: string, b: Record<string, string>) => form(`${reg}/Bundles/${enc_(sid)}`, b),
    assignItem: (bundle: string, object: string) => form(`${reg}/Bundles/${enc_(bundle)}/ItemAssignments`, { ObjectSid: object }),
    unassignItem: (bundle: string, sid: string) => del(`${reg}/Bundles/${enc_(bundle)}/ItemAssignments/${enc_(sid)}`),
    evaluate: (bundle: string) => form(`${reg}/Bundles/${enc_(bundle)}/Evaluations`, {}),
    createDocument: (b: Record<string, string>) => form(`${reg}/SupportingDocuments`, b),
    /** Pièce jointe : envoyée directement au fournisseur, jamais conservée par nos serveurs. */
    uploadDocument: (b: Record<string, string>, file: Blob, name: string) => {
      const data = new FormData(); for (const [k, v] of Object.entries(b)) data.set(k, v); data.set('File', file, name);
      return http('https://numbers-upload.twilio.com/v2/RegulatoryCompliance/SupportingDocuments', { method: 'POST', headers: { Authorization: auth }, body: data }, 'twilio');
    },
    numberPricing: (country: string) => get(`https://pricing.twilio.com/v1/PhoneNumbers/Countries/${country}`),
    smsPricing: (country: string) => get(`https://pricing.twilio.com/v1/Messaging/Countries/${country}`),
    lookup: (phone: string) => get(`https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(phone)}`),
    buy: (b: Record<string, string>) => form(`${acct}/IncomingPhoneNumbers.json`, b),
    owned: (phone: string) => get(`${acct}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phone)}`),
    release: (sid: string) => http(`${acct}/IncomingPhoneNumbers/${encodeURIComponent(sid)}.json`, { method: 'DELETE', headers: { Authorization: auth } }, 'twilio'),
    send: (b: Record<string, string>) => form(`${acct}/Messages.json`, b),
    message: (id: string) => get(`${acct}/Messages/${enc_(id)}.json`),
    cancel: (id: string) => form(`${acct}/Messages/${enc_(id)}.json`, { Status: 'canceled' }),
    media: (url: string) => fetch(url, { headers: { Authorization: auth }, signal: AbortSignal.timeout(20_000), cache: 'no-store' }),
    // Envois programmés : ils passent par un service de messagerie, sans toucher à la réception propre à chaque numéro.
    createService: (name: string) => form('https://messaging.twilio.com/v1/Services', { FriendlyName: name, UseInboundWebhookOnNumber: 'true' }),
    addToService: (service: string, numberSid: string) => form(`https://messaging.twilio.com/v1/Services/${enc_(service)}/PhoneNumbers`, { PhoneNumberSid: numberSid }),
    // WhatsApp en libre-service : un sous-compte par client, puis enregistrement de l'expéditeur.
    createSubaccount: (name: string) => form('https://api.twilio.com/2010-04-01/Accounts.json', { FriendlyName: name }),
    createSender: (b: unknown) => json('https://messaging.twilio.com/v2/Channels/Senders', b),
    sender: (id: string) => get(`https://messaging.twilio.com/v2/Channels/Senders/${enc_(id)}`),
    updateSender: (id: string, b: unknown) => json(`https://messaging.twilio.com/v2/Channels/Senders/${enc_(id)}`, b),
    deleteSender: (id: string) => del(`https://messaging.twilio.com/v2/Channels/Senders/${enc_(id)}`),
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
    buy: (number: string, registration?: Record<string, string>) => call('POST', `/numbers/buy/${encodeURIComponent(number)}`, { dedicated_number: number, type: 'sms', ...(registration ? { registration_data: registration } : {}) }),
    owned: () => call('GET', '/numbers?limit=100'),
    cancel: (messageId: string) => call('PUT', `/sms/${encodeURIComponent(messageId)}/cancel`),
    mmsPrice: (media_file: string, messages: unknown[]) => call('POST', '/mms/price', { media_file, messages }),
    mmsSend: (media_file: string, messages: unknown[]) => call('POST', '/mms/send', { media_file, messages }),
    inboundRule: (url: string, number: string) => call('POST', '/automations/sms/inbound', { dedicated_number: number, rule_name: `Coinvera ${number}`, message_search_type: 0, message_search_term: '', action: 'URL', action_address: url, enabled: 1, webhook_type: 'post' }),
    receiptRule: (url: string) => call('POST', '/automations/sms/receipts', { rule_name: 'Coinvera receipts', match_type: 0, action: 'URL', action_address: url, enabled: 1 }),
    inboundRules: () => call('GET', '/automations/sms/inbound'),
    receiptRules: () => call('GET', '/automations/sms/receipts'),
  };
}
