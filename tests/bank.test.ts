import { beforeEach, describe, expect, it, vi } from 'vitest';
// Comptes bancaires : ordre imposé, propriété des comptes, pièces jamais conservées, erreurs publiques.
const { store, calls, next } = vi.hoisted(() => ({ store: {} as Record<string, any>, calls: [] as any[], next: { fn: null as null | ((m: string, p: string, b: any) => any) } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p] }), set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; } });
  return { db: { doc, collection: (c: string) => ({ where: (f: string, _o: string, v: any) => ({ get: async () => ({ docs: Object.entries(store).filter(([k, d]) => k.startsWith(c + '/') && d[f] === v).map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d })) }) }) }) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async () => {}, audit: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/scarab/client', async () => { const a = await vi.importActual<any>('@/lib/scarab/client'); return { ...a, sp: async (m: string, p: string, o: any) => { calls.push({ m, p, b: o?.body }); return next.fn!(m, p, o?.body); } }; });
import { SpError } from '@/lib/scarab/client';
import { registerCustomer, sendKyc, requestAccount, depositsOf, ownedAccount, KYC } from '@/lib/bank';
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; calls.length = 0; });
const cust = { first_name: 'Maria', last_name: 'Lopez', email: 'm@x.com', country: 'ES' };
const f = { content_base64: 'QUJD', mime: 'image/jpeg' as const };
describe('comptes bancaires', () => {
  it('un seul dossier par utilisateur et propriété enregistrée', async () => {
    next.fn = () => ({ data: { id: 'C1', verification_status: 'draft' } });
    await registerCustomer('u1', cust as any); await expect(registerCustomer('u1', cust as any)).rejects.toMatchObject({ code: 'bank_customer_exists' }); expect(store['bank_customer_ids/C1'].uid).toBe('u1');
  });
  it('le compte exige une identité approuvée', async () => {
    next.fn = (m, p) => p === '/bank-customers' ? { data: { id: 'C1', verification_status: 'draft' } } : { data: { id: 'C1', verification_status: 'draft' } };
    await registerCustomer('u1', cust as any); await expect(requestAccount('u1', { currency: 'EUR', employment_status: 'EMPLOYED', income_band: '1', source_of_income: 'SALARY', utility_bill: f, bank_statement: f })).rejects.toMatchObject({ code: 'bank_kyc_required' });
    expect(calls.some(c => c.p === '/bank-accounts')).toBe(false);
  });
  it('les pièces sont transmises mais jamais stockées', async () => {
    next.fn = () => ({ data: { id: 'C1', verification_status: 'draft' } }); await registerCustomer('u1', cust as any);
    next.fn = () => ({ data: { verification_status: 'submitted' } });
    await sendKyc('u1', KYC.parse({ date_of_birth: '1990-01-01', phone_number: '+34600111222', address: 'Calle 1', city: 'Madrid', state: 'MD', postal_code: '28001', tax_id: '123', tax_id_type: 'TIN', document_type: 'PASSPORT', document_number: 'P123', document_issue_date: '2020-01-01', document_expiry_date: '2999-01-01', id_document: f, selfie: f }));
    expect(JSON.stringify(calls.at(-1).b)).toContain('QUJD'); expect(JSON.stringify(store)).not.toContain('QUJD'); expect(store['bank_customers/u1'].status).toBe('submitted');
  });
  it('un mineur est refusé', () => { expect(() => KYC.parse({ date_of_birth: '2020-01-01', phone_number: '+34600111222', address: 'a b', city: 'c', state: 's', postal_code: '1', tax_id: '1x', tax_id_type: 'TIN', document_type: 'PASSPORT', document_number: 'P123', document_issue_date: '2020-01-01', document_expiry_date: '2999-01-01', id_document: f, selfie: f })).toThrow(); });
  it('refus du prestataire : codes publics', async () => {
    next.fn = () => { throw new SpError(403, 'http_403'); }; await expect(registerCustomer('u1', cust as any)).rejects.toMatchObject({ code: 'bank_not_enabled', status: 403 });
    next.fn = () => { throw new SpError(422, 'country:not_supported'); }; await expect(registerCustomer('u1', cust as any)).rejects.toMatchObject({ code: 'bank_country_unsupported' });
  });
  it('les virements d’un compte d’autrui sont inaccessibles', async () => {
    store['bank_accounts/A1'] = { merchantId: 'u2', currency: 'EUR' }; next.fn = () => ({ data: [] });
    await expect(depositsOf('u1', 'A1')).rejects.toMatchObject({ code: 'bank_not_found' }); await expect(ownedAccount('u2', 'A1')).resolves.toBeTruthy(); expect(calls.length).toBe(0);
  });
});
