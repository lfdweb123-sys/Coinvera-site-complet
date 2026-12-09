import { describe, expect, it, vi } from 'vitest';
// Commission du site : 1 % sur les paiements crypto ScarabPay (+ 0,5 % ScarabPay = 1,5 %), taux habituel sur les autres.
const { entries } = vi.hoisted(() => ({ entries: [] as any[] }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ platformFeeBps: 150, scarabpayPlatformFeeBps: 100 }) }));
vi.mock('@/lib/ledger', () => ({ postEntry: (_t: any, _id: string, _m: string, _k: string, lines: any[]) => { entries.push(lines); }, readBal: async () => ({ available: 0, totalReceived: 0, feesPaid: 0 }), writeBal: () => {} }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: () => ({}), runTransaction: async (fn: any) => fn({ get: async () => ({ exists: true, data: () => ({ status: 'pending', mode: 'live', merchantId: 'm1', amount: 100e6 }) }), update: (_r: any, d: any) => { entries.push(d); } }) } }));
import { settlePayment } from '@/lib/settle';
describe('commission du site', () => {
  it('ScarabPay : 1 % pour le site + 0,5 % ScarabPay = 1,5 % au total', async () => {
    entries.length = 0; await settlePayment('t1', { amount: 100, fee: 0.5 }, 'scarabpay');
    expect(entries[0].find((l: any) => l.account === 'platform:revenue').amount).toBe(1e6); expect(entries[0].find((l: any) => l.account === 'merchant:m1:available').amount).toBe(98.5e6);
  });
  it('autres prestataires : commission habituelle', async () => {
    entries.length = 0; await settlePayment('t2', { amount: 100, fee: 1.5 });
    expect(entries[0].find((l: any) => l.account === 'platform:revenue').amount).toBe(1.5e6);
  });
});
