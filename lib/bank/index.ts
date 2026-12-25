import { z } from 'zod';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { notify } from '../audit';
import { info } from '../log';
import { sp, SpError, SpUnknown } from '../scarab/client';
// Comptes bancaires personnels (USD, GBP, EUR) ouverts via ScarabPay. Ordre imposé : client → vérification → approbation → compte.
// Les pièces justificatives passent UNE fois vers le prestataire et ne sont JAMAIS conservées chez nous ; les coordonnées bancaires sont relues à la source à chaque affichage.
export const CURRENCIES = ['USD', 'GBP', 'EUR'] as const;
export const custRef = (uid: string) => db.doc(`bank_customers/${uid}`);
const T = z.string().trim();
const NAME = T.min(1).max(80).regex(/^[\p{L}][\p{L} .'-]*$/u);
const FILE = z.object({ content_base64: z.string().max(2_200_000).regex(/^[A-Za-z0-9+/=]+$/), mime: z.enum(['image/jpeg', 'image/png', 'application/pdf']) });
const DATE = T.regex(/^\d{4}-\d{2}-\d{2}$/).refine(d => !isNaN(Date.parse(d + 'T00:00:00Z')));
const adult = (d: string) => { const b = new Date(d + 'T00:00:00Z'), t = new Date(); let a = t.getUTCFullYear() - b.getUTCFullYear(); if (t.getUTCMonth() < b.getUTCMonth() || (t.getUTCMonth() === b.getUTCMonth() && t.getUTCDate() < b.getUTCDate())) a--; return a >= 18; };
export const CUSTOMER = z.object({ first_name: NAME, middle_name: NAME.optional().or(z.literal('')), last_name: NAME, email: T.email().max(254), country: T.regex(/^[A-Za-z]{2}$/).transform(s => s.toUpperCase()) });
export const KYC = z.object({ date_of_birth: DATE.refine(adult, 'underage'), phone_number: T.regex(/^\+\d{6,15}$/), address: T.min(3).max(200), city: T.min(1).max(100), state: T.min(1).max(100), postal_code: T.min(1).max(20), tax_id: T.min(2).max(64), tax_id_type: T.min(2).max(30),
  document_type: z.enum(['PASSPORT', 'NATIONAL_ID', 'DRIVERS_LICENSE']), document_number: T.min(3).max(64), document_issue_date: DATE, document_expiry_date: DATE.refine(d => Date.parse(d + 'T00:00:00Z') > Date.now(), 'expired'), id_document: FILE, selfie: FILE });
export const ACCOUNT = z.object({ currency: z.enum(CURRENCIES), employment_status: T.min(2).max(40), income_band: T.min(1).max(60), source_of_income: T.min(2).max(40), utility_bill: FILE, bank_statement: FILE });

// Appel : les refus du prestataire deviennent des codes publics (jamais son vocabulaire ni ses détails).
async function bx(method: 'GET' | 'POST', path: string, body?: unknown) {
  try { return await sp(method, path, { body }); }
  catch (e) {
    if (e instanceof SpUnknown) throw e;
    if (!(e instanceof SpError)) throw e;
    const h: any = new HttpError(e.status === 429 ? 429 : 400, map(e)); h.fields = e.fields; if (h.code === 'bank_not_enabled') h.status = 403; if (e.status === 404) h.status = 404; throw h;
  }
}
function map(e: SpError): string {
  if (e.status === 403) return 'bank_not_enabled';
  if (e.status === 404) return 'bank_not_found';
  if (e.code === 'country:not_supported') return 'bank_country_unsupported';
  if (e.code === 'currency:not_supported') return 'bank_currency_unsupported';
  if (e.status === 409) return 'bank_state';
  if (e.code === 'validation_error') return 'validation_error';
  return 'bank_unavailable';
}
export async function getCustomer(uid: string) { const s = await custRef(uid).get(); return s.exists ? (s.data() as Record<string, any>) : null; }
export const customerView = (c: Record<string, any> | null) => c ? { registered: true, firstName: c.firstName, lastName: c.lastName, email: c.email, country: c.country, status: c.status ?? 'draft', reason: c.reason ?? null } : null;
const sync = async (uid: string, d: any) => { const patch = { status: String(d?.verification_status ?? 'draft'), reason: d?.verification_reason ? String(d.verification_reason).slice(0, 300) : null, updatedAt: Date.now() }; await custRef(uid).set(patch, { merge: true }); return patch; };

export async function registerCustomer(uid: string, i: z.infer<typeof CUSTOMER>) {
  if (await getCustomer(uid)) throw new HttpError(409, 'bank_customer_exists');
  const r = await bx('POST', '/bank-customers', { first_name: i.first_name, ...(i.middle_name ? { middle_name: i.middle_name } : {}), last_name: i.last_name, email: i.email, country: i.country }), d = r.data ?? {};
  if (!d.id) throw new HttpError(502, 'bank_unavailable');
  await db.doc(`bank_customer_ids/${d.id}`).set({ uid, createdAt: Date.now() });
  await custRef(uid).set({ merchantId: uid, customerId: d.id, firstName: i.first_name, lastName: i.last_name, email: i.email, country: i.country, status: String(d.verification_status ?? 'draft'), reason: null, createdAt: Date.now(), updatedAt: Date.now() });
  info('bank.customer_registered', { merchantId: uid, customerId: d.id }); return customerView(await getCustomer(uid));
}
export async function sendKyc(uid: string, i: z.infer<typeof KYC>) {
  const c = await getCustomer(uid); if (!c?.customerId) throw new HttpError(409, 'bank_customer_required');
  if (['submitted', 'approved'].includes(c.status)) throw new HttpError(409, 'bank_state');
  const r = await bx('POST', `/bank-customers/${c.customerId}/kyc`, i); const p = await sync(uid, r.data ?? { verification_status: 'submitted' });
  info('bank.kyc_sent', { merchantId: uid }); return customerView({ ...c, ...p });
}
export async function refreshCustomer(uid: string) {
  const c = await getCustomer(uid); if (!c?.customerId) return null;
  if (!['submitted', 'draft'].includes(c.status) && c.status !== 'rejected') return customerView(c);
  const before = c.status, r = await bx('GET', `/bank-customers/${c.customerId}`); const p = await sync(uid, r.data);
  if (before !== p.status && p.status === 'approved') await notify(uid, 'Identité vérifiée', 'Vous pouvez maintenant ouvrir un compte bancaire.', '/dashboard/comptes-bancaires').catch(() => {});
  if (before !== p.status && p.status === 'rejected') await notify(uid, 'Vérification refusée', p.reason ? `Motif : ${p.reason}.` : 'Votre vérification d’identité a été refusée.', '/dashboard/comptes-bancaires').catch(() => {});
  return customerView({ ...c, ...p });
}
export async function requestAccount(uid: string, i: z.infer<typeof ACCOUNT>) {
  const c = await refreshCustomer(uid); if (!c) throw new HttpError(409, 'bank_customer_required'); if (c.status !== 'approved') throw new HttpError(409, 'bank_kyc_required');
  const cust = (await getCustomer(uid))!;
  const r = await bx('POST', '/bank-accounts', { customer_id: cust.customerId, currency: i.currency, employment_status: i.employment_status, income_band: i.income_band, source_of_income: i.source_of_income, utility_bill: i.utility_bill, bank_statement: i.bank_statement }), d = r.data ?? {};
  if (!d.id) throw new HttpError(502, 'bank_unavailable');
  await db.doc(`bank_accounts/${d.id}`).set({ merchantId: uid, currency: i.currency, status: String(d.status ?? 'pending'), createdAt: Date.now(), updatedAt: Date.now() }, { merge: true });
  info('bank.account_requested', { merchantId: uid, accountId: d.id, currency: i.currency }); return d.id as string;
}
const DETAIL_KEYS = ['account_name', 'account_number', 'routing_number', 'iban', 'bic', 'swift_code', 'sort_code', 'bank_name', 'bank_address'] as const;
export const detailsOf = (d: any) => Object.fromEntries(DETAIL_KEYS.filter(k => d && typeof d[k] === 'string' && d[k]).map(k => [k, String(d[k])]));
export async function ownedAccount(uid: string, id: string) { const o = (await db.doc(`bank_accounts/${id}`).get()).data(); if (!o || o.merchantId !== uid) throw new HttpError(404, 'bank_not_found'); return o; }
export async function myAccounts(uid: string) {
  const docs = (await db.collection('bank_accounts').where('merchantId', '==', uid).get()).docs, out: any[] = [];
  for (const d of docs) {
    const o = d.data(); let status = o.status, details: Record<string, string> = {}, reason: string | null = null;
    try { const a = (await bx('GET', `/bank-accounts/${d.id}`)).data ?? {}; status = String(a.status ?? status); reason = a.failure_reason ? String(a.failure_reason).slice(0, 200) : null; if (status === 'active') details = detailsOf(a.details);
      if (status !== o.status) { await db.doc(`bank_accounts/${d.id}`).update({ status, updatedAt: Date.now() }); if (status === 'active') await notify(uid, 'Compte bancaire ouvert', `Votre compte ${o.currency} est ouvert : retrouvez ses coordonnées sur la page Comptes bancaires.`).catch(() => {}); } } catch { /* on garde le dernier état connu */ }
    out.push({ id: d.id, currency: o.currency, status, reason, details, createdAt: o.createdAt });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
export async function depositsOf(uid: string, id: string) {
  await ownedAccount(uid, id); const list = ((await bx('GET', `/bank-accounts/${id}/deposits`)).data as any[]) ?? [];
  return list.slice(0, 200).map(x => ({ id: String(x.id), status: String(x.status ?? ''), sourceCurrency: String(x.source_currency ?? ''), sourceAmount: (Number(x.source_amount_minor ?? 0) / 100).toFixed(2), amount: (Number(x.amount_minor ?? 0) / 100).toFixed(2), fee: (Number(x.fee_minor ?? 0) / 100).toFixed(2), at: String(x.occurred_at ?? '') }));
}
