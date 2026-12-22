import { beforeEach, describe, expect, it, vi } from 'vitest';
const { store, db, charge } = vi.hoisted(() => {
  const store: Record<string, any> = {}; let n = 0;
  const ref = (p: string): any => ({ id: p.split('/').pop(), path: p, get: async () => ({ exists: p in store, data: () => (p in store ? { ...store[p] } : undefined) }), set: async (v: any) => { store[p] = v; }, update: async (v: any) => { store[p] = { ...store[p], ...v }; }, create: async (v: any) => { if (p in store) throw new Error('exists'); store[p] = v; } });
  const query = (col: string, f: [string, string, any][]): any => ({ where: (a: string, op: string, v: any) => query(col, [...f, [a, op, v]]), limit: () => query(col, f), get: async () => ({ docs: Object.entries(store).filter(([k, v]) => k.startsWith(col + '/') && f.every(([a, op, x]) => (op === 'in' ? x.includes(v[a]) : v[a] === x))).map(([k, v]) => ({ id: k.split('/')[1], data: () => v, ref: ref(k) })) }) });
  const db = { doc: ref, collection: (c: string) => ({ ...query(c, []), doc: (id?: string) => ref(`${c}/${id ?? 'PAY' + String(++n).padStart(17, '0')}`) }), runTransaction: async (fn: any) => fn({ get: (r: any) => r.get(), set: (r: any, v: any) => r.set(v), update: (r: any, v: any) => r.update(v), create: (r: any, v: any) => r.create(v) }) };
  return { store, db, charge: { status: 'pending', amount: 0, made: [] as any[] } };
});
vi.mock('@/lib/firebase-admin', () => ({ db, adminAuth: {} }));
vi.mock('@/lib/fiat/rates', () => ({ liveRate: async () => 600 }));
vi.mock('@/lib/fiat/settings', () => ({ fiatSettings: async () => ({ bufferXofBps: 150 }) }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/caisse/push', () => ({ notifyShop: async () => {} }));
vi.mock('@/lib/processor', () => ({
  createCharge: async (_m: string, b: any) => { charge.made.push(['card', b]); charge.amount = b.amount; return { id: 'ch_card', checkout_url: 'https://pay.example/c' }; },
  getCharge: async () => ({ status: charge.status, amount: charge.amount, fee: 0.2 }),
}));
vi.mock('@/lib/scarabpay/client', () => ({
  createInvoice: async (_m: string, b: any) => { charge.made.push(['crypto', b]); return { id: 'inv_abc', checkout_url: 'https://pay.example/i' }; },
  getInvoice: async () => ({ id: 'inv_abc', order_id: charge.made[0][1].order_id, status: charge.status, amount: charge.made[0][1].amount, paid_amount: String(charge.amount), expires_at: new Date(Date.now() - 1000).toISOString() }),
  listPayments: async () => ({ data: [] }), getProject: async () => ({ fee_percent: 0.5 }), ScarabPayError: class extends Error {},
}));
import { checkPay, onCaisseWebhook, startPay } from '@/lib/caisse/pay';
import { onlineViews, usdFor } from '@/lib/caisse/online';

const shop = { uid: 'u1', name: 'Chez Ada', cc: 'BJ', cur: 'XOF', status: 'active', balance: 0, plan: 'essentiel', email: 'a@b.co' } as any;
const order = (methodId: string) => startPay({ kind: 'order', shop, targetId: 'order0001', methodId, payerName: 'Ali', amount: 6000, credit: 5700 });
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; Object.assign(charge, { status: 'pending', amount: 0, made: [] });
  Object.assign(process.env, { PROCESSOR_BASE_URL: 'https://p.example', PROCESSOR_API_KEY: 'k', SCARABPAY_API_KEY: 'sk_live_x', BREVO_API_KEY: '' });
  delete process.env.COLLECTION_PROVIDER;
  store['caisse_shops/u1'] = { ...shop }; store['caisse_orders/order0001'] = { shopId: 'u1', no: 7, status: 'unpaid', total: 5700, customer: {} };
});
describe('caisse : carte et crypto de Coinvera', () => {
  it('convertit en dollars avec le coussin de change, au centime supérieur', async () => {
    expect(await usdFor(6000, 'XOF')).toBe(10.15);
    expect((await onlineViews(6000, 'XOF')).map(m => m.id)).toEqual(['cv_card', 'cv_crypto']);
    expect(await onlineViews(100, 'XOF')).toEqual([]);   // moins de 1 $
  });
  it('n’affiche rien sans clés de prestataire', async () => {
    process.env.PROCESSOR_API_KEY = ''; process.env.SCARABPAY_API_KEY = '';
    expect(await onlineViews(6000, 'XOF')).toEqual([]);
    await expect(order('cv_crypto')).rejects.toMatchObject({ code: 'caisse_method' });
  });
  for (const [method, chargeId] of [['cv_card', 'ch_card'], ['cv_crypto', 'inv_abc']]) {
    it(`${method} : crédite le marchand une seule fois, après confirmation chez le prestataire`, async () => {
      const p = await order(method);
      expect(p).toMatchObject({ status: 'awaiting', flow: 'online', usd: 10.15, amount: 6000 });
      expect(await onCaisseWebhook(chargeId)).toBe(true);
      expect(store['caisse_shops/u1'].balance).toBe(0);   // le signal seul ne crédite pas
      charge.status = 'paid'; charge.amount = 10.15;
      await onCaisseWebhook(chargeId); await onCaisseWebhook(chargeId);
      expect(store['caisse_shops/u1'].balance).toBe(5700);
      expect(store['caisse_orders/order0001'].status).toBe('paid');
      expect((await checkPay(p.id)).status).toBe('paid');
    });
  }
  it('crypto incomplète : aucun crédit, à examiner', async () => {
    const p = await order('cv_crypto'); charge.status = 'underpaid'; charge.amount = 4;
    expect((await checkPay(p.id, { force: true })).status).toBe('review');
    expect(store['caisse_shops/u1'].balance).toBe(0); expect(store['caisse_orders/order0001'].status).toBe('unpaid');
  });
});
