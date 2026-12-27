import { beforeEach, describe, expect, it, vi } from 'vitest';
// Transferts internationaux : prix serveur, réservation avant envoi, remboursement intégral en cas d'échec, jamais deux envois, marge toujours positive.
const { store, calls, next, state } = vi.hoisted(() => ({ store: {} as Record<string, any>, calls: [] as any[], next: { fn: null as null | ((m: string, p: string, b: any) => any) }, state: { wallet: 1_000_000 } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p] }), set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; } });
  const tx = { get: (r: any) => r.get(), create: (r: any, d: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = d; }, set: (r: any, d: any, o?: any) => r.set(d, o), update: (r: any, d: any) => r.update(d) };
  return { db: { doc, runTransaction: async (f: any) => f(tx), collection: (c: string) => ({ where: (f: string, _o: string, v: any) => { const get = async () => ({ docs: Object.entries(store).filter(([k, d]) => k.startsWith(c + '/') && d[f] === v).map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d })) }); return { get, limit: () => ({ get }) }; } }) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notify: async () => {}, merchantLabel: async () => 'x', audit: async () => {} }));
vi.mock('@/lib/receipt-events', () => ({ receiptTransfer: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'x:' + Buffer.from(s).toString('base64'), dec: (s: string) => Buffer.from(s.slice(2), 'base64').toString() }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/scarab/refill', () => ({ ensureScarabFunds: async () => {} }));
vi.mock('@/lib/scarab/catalog', () => ({ wallet: async () => ({ mode: 'live', availableMinor: state.wallet }) }));
vi.mock('@/lib/scarab/client', async () => { const a = await vi.importActual<any>('@/lib/scarab/client'); return { ...a, sp: async (m: string, p: string, o: any = {}) => { calls.push({ m, p, b: o.bodyRaw ? JSON.parse(o.bodyRaw) : o.body }); return next.fn!(m, p, calls.at(-1).b); } }; });
import { SpError, SpUnknown } from '@/lib/scarab/client';
import { createTransfer, reconcileTransfer, forgetMethods, ownedTransfer, methods } from '@/lib/scarab/transfers';
import { transferMargin } from '@/lib/scarab/transfer-settings';

const METHOD = { id: 3, country: 'CM', currency: 'XAF', type: 'mobile_money', execution: 'automatic', min: '5.00', max: '1000.00', sender_requirement: 'none', sender_missing: [], fields: [{ key: 'account_name', required: true, options: [] }, { key: 'account_number', required: true, options: [], pattern: '^[0-9]{9}$' }, { key: 'network', required: true, options: [{ value: 'mtn', label: 'MTN' }] }] };
const api = (post: (b: any) => any, get?: () => any) => (m: string, p: string, b: any) => {
  if (p === '/payouts/methods') return { data: [METHOD, { ...METHOD, id: 4, sender_requirement: 'company_details', sender_missing: ['city'] }] };
  if (p === '/payouts/quotes') return { data: { fee: '0.50', total: '100.50', rate: '600', receive_estimate: '60000', currency: 'XAF' } };
  if (m === 'POST') return post(b);
  if (get) return get();
  throw new SpError(404, 'http_404');
};
const req = { methodId: 3, amount: '100.00', reason: 'family_support' as const, beneficiary: { account_name: 'John Doe', account_number: '677000000', network: 'mtn' }, requestId: 'click-0001', expectedTotal: '104.02' };
const bal = () => store['balances/u1'];
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; calls.length = 0; state.wallet = 1_000_000; forgetMethods(); store['transfer_settings/config'] = { enabled: true, flat: 1, bps: 250 }; store['balances/u1'] = { available: 500_000_000 }; });
const sent = () => calls.filter(c => c.m === 'POST' && c.p === '/payouts');

describe('transferts internationaux', () => {
  it('la marge reste d’au moins 1,5 % même réglée à zéro', () => { expect(transferMargin(10_050, { flat: 1, bps: 250 })).toBe(352); expect(transferMargin(10_050, { flat: 0, bps: 0 })).toBe(151); });
  it('les destinations dont la fiche expéditeur est incomplète sont masquées', async () => { next.fn = api(() => ({})); expect((await methods()).map(m => m.id)).toEqual([3]); });
  it('réserve montant + frais + marge, puis encaisse la marge à la livraison', async () => {
    next.fn = api(() => ({ data: { id: 'P1', status: 'processing', total: '100.50' } }));
    const id = await createTransfer('u1', req);
    expect(bal().available).toBe(500_000_000 - 104_020_000); expect(bal().transfer_reserved).toBe(104_020_000);
    expect(sent()[0].b).toMatchObject({ client_reference: id, method_id: 3, amount: '100.00', payment_reason: 'family_support' });
    next.fn = api(() => ({}), () => ({ data: { id: 'P1', status: 'completed', total: '100.50', receive: '60000', receive_final: true, pickup_code: '9911' } }));
    await reconcileTransfer(id); await reconcileTransfer(id);
    expect(bal().transfer_reserved).toBe(0); expect(bal().available).toBe(395_980_000);
    const done = store[`ledger_entries/transfer_done_${id}`];
    expect(done.lines.find((l: any) => l.account === 'central:funds').amount).toBe(100_500_000);
    expect(done.lines.find((l: any) => l.account === 'platform:revenue').amount).toBe(3_520_000);
    expect(store[`transfers/${id}`].payloadEnc).toBeNull();
  });
  it('échec : tout est rendu, frais compris', async () => {
    next.fn = api(() => ({ data: { id: 'P1', status: 'processing' } })); const id = await createTransfer('u1', req);
    next.fn = api(() => ({}), () => ({ data: { status: 'failed', failure_reason: 'x' } })); await reconcileTransfer(id);
    expect(bal().available).toBe(500_000_000); expect(bal().transfer_reserved).toBe(0);
  });
  it('refus net : remboursé tout de suite', async () => {
    next.fn = api(() => { throw new SpError(422, 'validation_error', { 'beneficiary.account_number': ['bad'] }); });
    await expect(createTransfer('u1', req)).rejects.toMatchObject({ code: 'transfer_beneficiary_invalid' }); expect(bal().available).toBe(500_000_000);
    await expect(createTransfer('u1', req)).rejects.toMatchObject({ code: 'transfer_beneficiary_invalid' }); expect(sent()).toHaveLength(1);
  });
  it('sans réponse : les fonds restent réservés, et un refus ultérieur est vérifié avant tout remboursement', async () => {
    next.fn = api(() => { throw new SpUnknown(); }); const id = await createTransfer('u1', req);
    expect(bal().transfer_reserved).toBe(104_020_000);
    store[`transfers/${id}`].createdAtMs -= 60_000;
    let reads = 0; next.fn = (m, p, b) => { if (m === 'GET' && p === `/payouts/${id}`) { if (++reads === 1) throw new SpError(404, 'http_404'); return { data: { id: 'P1', status: 'processing' } }; } return api(() => { throw new SpError(401, 'gateway:invalid_signature'); })(m, p, b); };
    await reconcileTransfer(id);
    expect(bal().transfer_reserved).toBe(104_020_000); expect(store[`transfers/${id}`].status).toBe('processing');
  });
  it('un double clic n’envoie qu’une fois', async () => { next.fn = api(() => ({ data: { status: 'processing' } })); const a = await createTransfer('u1', req), b = await createTransfer('u1', req); expect(a).toBe(b); expect(sent()).toHaveLength(1); });
  it('rien n’est débité : solde insuffisant, portefeuille trop bas, prix monté, bénéficiaire invalide, service fermé', async () => {
    next.fn = api(() => ({}));
    await expect(createTransfer('u1', { ...req, expectedTotal: '100.00' })).rejects.toMatchObject({ code: 'transfer_price_changed' });
    await expect(createTransfer('u1', { ...req, beneficiary: { ...req.beneficiary, account_number: 'abc' } })).rejects.toMatchObject({ code: 'transfer_beneficiary_invalid' });
    state.wallet = 100; await expect(createTransfer('u1', req)).rejects.toMatchObject({ code: 'transfer_unavailable' }); state.wallet = 1_000_000;
    store['balances/u1'] = { available: 1_000_000 }; await expect(createTransfer('u1', req)).rejects.toMatchObject({ code: 'insufficient_balance' });
    store['transfer_settings/config'] = { enabled: false }; await expect(createTransfer('u1', req)).rejects.toMatchObject({ code: 'transfer_disabled' });
    expect(sent()).toHaveLength(0); expect(bal().available).toBe(1_000_000);
  });
  it('le transfert d’un autre utilisateur est introuvable', async () => { next.fn = api(() => ({ data: { status: 'processing' } })); const id = await createTransfer('u1', req); await expect(ownedTransfer('u2', id)).rejects.toMatchObject({ code: 'transfer_not_found' }); });
});
describe('Business Visa Card', () => {
  it('tarifée comme la Platinum', async () => { const { categoryOf, isBusinessCard } = await import('@/lib/scarab/pricing'); expect(isBusinessCard('Business Visa Card')).toBe(true); expect(categoryOf('Business Visa Card')).toBe('platinum'); expect(isBusinessCard('Virtual')).toBe(false); });
});
