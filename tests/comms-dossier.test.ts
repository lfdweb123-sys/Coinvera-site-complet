import { beforeEach, describe, expect, it, vi } from 'vitest';
// Numéros à justificatifs : dossier envoyé au fournisseur, fonds réservés, achat automatique après validation, remboursement si refus. Aucun appel réel.
const { store, bal, tw, cfg } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>,
  tw: { bought: [] as any[], uploads: [] as any[], bundle: 'pending-review', numbers: ['+4930111'] as string[], compliant: true },
  cfg: { twilioOn: true, twilioSid: 'AC', twilioTokenEnc: 't', numberMarginBps: 3000, clicksendOn: false, complianceEmail: '', graceDays: 7 } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, id: p.split('/')[1], get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }),
    set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v, ...(v.docs ? { docs: { ...store[p]?.docs, ...v.docs } } : {}) } : v; }, create: async (v: any) => { if (p in store) throw new Error('exists'); store[p] = v; } });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]), limit: () => query(name, f),
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], ref: doc(p), data: () => ({ ...store[p] }) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []), runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: () => {} }));
vi.mock('@/lib/audit', () => ({ notify: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/comms/config', () => ({ commsConfig: async () => cfg, twilioReady: () => true, clicksendReady: () => false, secretOf: (v: string) => v, hookKey: async () => 'k' }));
vi.mock('@/lib/comms/providers', () => {
  class ProviderError extends Error { constructor(public status: number, public code: string) { super(code); } }
  const t = () => ({
    numberPricing: async () => ({ price_unit: 'USD', phone_number_prices: [{ number_type: 'local', current_price: '1.00' }] }),
    available: async () => ({ available_phone_numbers: tw.numbers.map(n => ({ phone_number: n, capabilities: { SMS: true }, address_requirements: 'any' })) }),
    regulations: async () => ({ results: [{ sid: 'RN1', end_user_type: 'individual', requirements: { end_user: [{ type: 'individual', fields: ['first_name'], detailed_fields: [{ machine_name: 'first_name', friendly_name: 'First name' }] }],
      supporting_document: [[{ requirement_name: 'address_proof', name: 'Address', accepted_documents: [{ type: 'utility_bill', name: 'Utility bill', fields: ['address_sids'] }] }]] } }] }),
    createAddress: async () => ({ sid: 'AD1' }), createEndUser: async () => ({ sid: 'IT1' }), createBundle: async () => ({ sid: 'BU1' }), assignItem: async () => ({ sid: 'BV1' }), unassignItem: async () => ({}),
    uploadDocument: async (b: any) => { tw.uploads.push(b); return { sid: 'RD1' }; }, createDocument: async () => ({ sid: 'RD2' }),
    evaluate: async () => (tw.compliant ? { status: 'compliant' } : { status: 'noncompliant', results: [{ friendly_name: 'Address', passed: false, failure_reason: 'missing' }] }),
    updateBundle: async () => ({}), bundle: async () => ({ status: tw.bundle }), buy: async (b: any) => { tw.bought.push(b); return { sid: 'PN1' }; },
  });
  return { ProviderError, twilio: t, clicksend: () => ({}) };
});
import { addDocument, createDossier, submitDossier } from '@/lib/comms/compliance';
import { buyNumber, searchNumbers, settleDossier } from '@/lib/comms/numbers';
const dossier = 'u1_' + 'd'.repeat(12);
const open = async () => {
  await createDossier('u1', { requestId: 'd'.repeat(12), country: 'DE', type: 'local', endUserType: 'individual', address: { name: 'A B', street: 'Rue 1', city: 'Berlin', region: 'BE', postalCode: '10115', country: 'DE' }, attributes: { first_name: 'A' } }, 'a@b.co');
  await addDocument('u1', dossier, 'address_proof', 'utility_bill', {}, new File(['x'], 'facture.pdf', { type: 'application/pdf' }));
  await submitDossier('u1', dossier);
};
const order = async (substitute = false) => { const [o] = await searchNumbers('DE', 'local'); return buyNumber('u1', { country: 'DE', type: 'local', key: o.key, requestId: 'n'.repeat(12), maxUnits: 5_000_000, autoRenew: false, dossierId: dossier, substitute }); };
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; bal.available = 10_000_000; Object.assign(tw, { bought: [], uploads: [], bundle: 'pending-review', numbers: ['+4930111'], compliant: true }); });
describe('numéros à justificatifs', () => {
  it('propose le numéro réglementé et exige un dossier', async () => {
    const [o] = await searchNumbers('DE', 'local'); expect(o.needs).toBe('dossier');
    await expect(buyNumber('u1', { country: 'DE', type: 'local', key: o.key, requestId: 'n'.repeat(12), maxUnits: 5_000_000, autoRenew: false })).rejects.toMatchObject({ code: 'dossier_required' });
    expect(bal.available).toBe(10_000_000);
  });
  it('joint l’adresse à la pièce et affiche les points à corriger', async () => {
    tw.compliant = false; await open();
    expect(JSON.parse(tw.uploads[0].Attributes)).toEqual({ address_sids: ['AD1'] });
    expect(store[`comms_compliance/${dossier}`]).toMatchObject({ status: 'draft', failures: ['Address : missing'] });
  });
  it('réserve les fonds, puis achète seul après validation', async () => {
    await open(); expect((await order()).status).toBe('awaiting'); expect(tw.bought).toHaveLength(0); expect(bal.comms_reserved).toBe(1_300_000);
    tw.bundle = 'twilio-approved'; await settleDossier(dossier); await settleDossier(dossier);
    expect(tw.bought).toHaveLength(1); expect(tw.bought[0]).toMatchObject({ PhoneNumber: '+4930111', BundleSid: 'BU1', AddressSid: 'AD1' }); expect(bal).toMatchObject({ comms_reserved: 0, comms_spent: 1_300_000 });
  });
  it('dossier refusé : remboursé sans achat', async () => { await open(); await order(); tw.bundle = 'twilio-rejected'; await settleDossier(dossier); expect(tw.bought).toHaveLength(0); expect(bal).toMatchObject({ available: 10_000_000, comms_reserved: 0 }); });
  it('numéro parti sans accord de remplacement : remboursé', async () => {
    await open(); await order(false); tw.numbers = ['+4930222']; tw.bundle = 'twilio-approved'; await settleDossier(dossier); expect(tw.bought).toHaveLength(0); expect(bal.available).toBe(10_000_000);
  });
  it('numéro parti avec accord : un équivalent au même prix est acheté', async () => {
    await open(); await order(true); tw.numbers = ['+4930333']; tw.bundle = 'twilio-approved'; await settleDossier(dossier); expect(tw.bought[0]).toMatchObject({ PhoneNumber: '+4930333' }); expect(bal.comms_spent).toBe(1_300_000);
  });
});
