import { beforeEach, describe, expect, it, vi } from 'vitest';
// Virements reçus, remboursement de fermeture et alertes de paiement : jamais deux fois, commission toujours prélevée.
const { store, pushes } = vi.hoisted(() => ({ store: {} as Record<string, any>, pushes: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p] }), set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; }, create: async (d: any) => { if (p in store) throw new Error('exists'); store[p] = d; }, delete: async () => { delete store[p]; } });
  const tx = { get: (r: any) => r.get(), create: (r: any, d: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = d; }, set: (r: any, d: any, o?: any) => r.set(d, o), update: (r: any, d: any) => r.update(d) };
  return { db: { doc, runTransaction: async (f: any) => f(tx), collection: () => ({}) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notify: async () => {}, notifyQuiet: async (_u: string, t: string) => { pushes.push(t); }, merchantLabel: async () => 'x' }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
import { recordDeposit, creditDeposit, bankCommission } from '@/lib/bank/incoming';
import { creditTermination } from '@/lib/scarab/cards';
import { notifyPurchase } from '@/lib/scarab/webhook';
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; pushes.length = 0; });
const dep = { id: 'DEP00001', status: 'received', amount_minor: 10_000, fee_minor: 100, source_amount_minor: 9000, source_currency: 'EUR', occurred_at: '2026-12-27 10:00:00' };

describe('virements reçus', () => {
  it('commission de 3 % par défaut, jamais sous 1,5 %', () => { expect(bankCommission(10_000, { flat: 0, bps: 300 })).toBe(300); expect(bankCommission(10_000, { flat: 0, bps: 0 })).toBe(150); });
  it('attend la confirmation, puis crédite une seule fois', async () => {
    await recordDeposit('u1', 'A1', dep); await recordDeposit('u1', 'A1', dep);
    expect(store['balances/u1']).toBeUndefined(); expect(store['bank_deposits/DEP00001'].status).toBe('pending');
    await creditDeposit('DEP00001'); await expect(creditDeposit('DEP00001')).rejects.toMatchObject({ code: 'scarab_wrong_state' });
    expect(store['balances/u1'].available).toBe(96_030_000);   // 99 $ après frais du prestataire, moins 3 %
  });
  it('en automatique, les anciens virements ne sont pas crédités', async () => {
    store['bank_settings/config'] = { auto: true, autoSince: Date.parse('2026-12-28T00:00:00Z'), flat: 0, bps: 300 };
    await recordDeposit('u1', 'A1', dep); expect(store['balances/u1']).toBeUndefined();
    await recordDeposit('u1', 'A1', { ...dep, id: 'DEP00002', occurred_at: '2026-12-29 10:00:00' }); expect(store['balances/u1'].available).toBe(96_030_000);
  });
});
describe('fermeture par le réseau', () => {
  it('terminated à 0 puis termination_refunded : reversé une seule fois', async () => {
    store['scarab_cards/C1'] = { merchantId: 'u1', status: 'active' };
    await creditTermination('C1', 0); await creditTermination('C1', 2500); await creditTermination('C1', 2500); await creditTermination('C1', 0);
    const b = store['balances/u1']; expect((b.available ?? 0) + (b.scarab_credit ?? 0)).toBe(25_000_000);
  });
});
describe('alerte de paiement', () => {
  const t = { transaction_id: 'T1', type: 'authorization', status: 'pending', amount_minor: 1799, merchant_name: 'NETFLIX', currency: 'USD' };
  it('une seule alerte pour autorisation puis encaissement, aucune pour un refus', async () => {
    store['scarab_cards/C1'] = { merchantId: 'u1', status: 'active', last4: '1234' };
    await notifyPurchase('u1', 'C1', t); await notifyPurchase('u1', 'C1', { ...t, status: 'completed' }); await notifyPurchase('u1', 'C1', { ...t, transaction_id: 'T2', type: 'capture', status: 'completed' });
    await notifyPurchase('u1', 'C1', { ...t, transaction_id: 'T3', status: 'declined' });
    expect(pushes).toEqual(['Paiement par carte']);
  });
});
