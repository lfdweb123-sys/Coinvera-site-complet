import { beforeEach, describe, expect, it, vi } from 'vitest';
// Retrait mobile money : calcul sans perte, réservation, envoi unique, remboursement sur refus certain, jamais sur réponse perdue.
const { store, feex, bal } = vi.hoisted(() => ({ store: {} as Record<string, any>, feex: { calls: [] as any[], impl: async (_p: string, _i?: any): Promise<any> => ({}) }, bal: { available: 0, reserved: 0, totalWithdrawn: 0 } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any) => { store[p] = v; }, update: async (v: any) => { store[p] = { ...store[p], ...v }; }, create: async (v: any) => { store[p] = v; } });
  return { db: { doc, runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
const entries: string[] = [];
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: (_t: any, id: string, _u: string, _ty: string, lines: any[]) => { expect(lines.filter(l => l.dir === 'debit').reduce((s, l) => s + l.amount, 0)).toBe(lines.filter(l => l.dir === 'credit').reduce((s, l) => s + l.amount, 0)); entries.push(id); } }));
vi.mock('@/lib/fiat/feexpay', () => ({ feexConfigured: () => true, shopId: () => 'shop', feexCall: (p: string, i?: any) => { feex.calls.push({ p, body: i?.body ? JSON.parse(i.body) : null }); return feex.impl(p, i); } }));
vi.mock('@/lib/fiat/rates', () => ({ payoutRate: async () => 600 }));
vi.mock('@/lib/audit', () => ({ notify: async () => {}, merchantLabel: async () => 'u' }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/receipt-events', () => ({ receiptMomo: async () => {} }));
vi.mock('@/lib/caisse/payout', () => ({ PAYOUT_METHODS: { BJ: [{ id: 'mtn', label: 'MTN', path: 'transfer/global', network: 'MTN', min: 50 }] }, payoutMethodOf: () => ({ path: 'transfer/global', network: 'MTN' }) }));
import { momoQuote, sanitizeMomo, MOMO_DEFAULTS } from '@/lib/momo/quote';
import { finishMomo, requestMomo } from '@/lib/momo/withdraw';
import { HttpError } from '@/lib/auth';
const ask = (requestId = 'r'.repeat(20), minLocal = 1) => requestMomo({ uid: 'u1' }, { methodId: 'mtn', phone: '0197000000', amountUnits: 20_000_000, requestId, minLocal });
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; entries.length = 0; feex.calls.length = 0; Object.assign(bal, { available: 50_000_000, reserved: 0, totalWithdrawn: 0 }); store['fiat_settings/payout'] = { mode: 'auto' }; feex.impl = async () => ({ reference: 'REF1', status: 'PENDING' }); });
describe('calcul', () => {
  it('la plateforme garde au moins 1 % après frais de payout, pour tous les montants', () => {
    const s = sanitizeMomo({ marginBps: 0, fixedUsd: 0 }); expect(s.marginBps).toBe(100);
    for (const usd of [5, 7.77, 100, 500]) for (const rate of [550.123, 600, 655.957]) { const u = Math.round(usd * 1e6); const { local } = momoQuote(u, rate, s); const cost = (local * (1 + s.feeBps / 10_000)) / rate; expect(usd - cost).toBeGreaterThanOrEqual(usd * 0.01); }
    expect(momoQuote(5_000_000, 600, MOMO_DEFAULTS).local).toBeLessThan(5 * 600);
  });
});
describe('retrait', () => {
  it('réserve, envoie une seule fois le montant en FCFA, puis règle', async () => {
    const r = await ask(); expect(r.status).toBe('processing'); expect(bal).toMatchObject({ available: 30_000_000, reserved: 20_000_000 });
    expect(feex.calls).toHaveLength(1); expect(feex.calls[0].body).toMatchObject({ phoneNumber: '2290197000000', network: 'MTN' });
    await ask(); expect(feex.calls).toHaveLength(1); expect(bal.available).toBe(30_000_000);   // même identifiant : rien de plus
    expect(await finishMomo(r.id, true, ['processing'])).toBe(true); expect(await finishMomo(r.id, false, ['processing'])).toBe(false); expect(bal).toMatchObject({ reserved: 0, totalWithdrawn: 20_000_000 });
  });
  it('refus certain : remboursé', async () => { feex.impl = async () => { throw new HttpError(400, 'payment_rejected'); }; expect((await ask()).status).toBe('failed'); expect(bal).toMatchObject({ available: 50_000_000, reserved: 0 }); });
  it('réponse perdue : à vérifier, jamais remboursé ni renvoyé', async () => { feex.impl = async () => { throw new HttpError(502, 'provider_unavailable'); }; expect((await ask()).status).toBe('needs_review'); expect(bal.reserved).toBe(20_000_000); });
  it('mode manuel : rien n’est envoyé', async () => { store['fiat_settings/payout'] = {}; expect((await ask()).status).toBe('pending_admin'); expect(feex.calls).toHaveLength(0); });
  it('solde insuffisant ou taux moins bon que celui affiché : refusé sans réservation', async () => {
    await expect(ask('a'.repeat(20), 10_000_000)).rejects.toMatchObject({ code: 'price_changed' }); bal.available = 1_000_000; await expect(ask('b'.repeat(20))).rejects.toMatchObject({ code: 'insufficient_balance' }); expect(entries).toHaveLength(0);
  });
});
describe('retrait automatique', () => {
  it('un envoi automatique refusé coupe l’automatique', async () => {
    feex.impl = async () => { throw new HttpError(400, 'payment_rejected'); };
    await requestMomo({ uid: 'u1' }, { methodId: 'mtn', phone: '0197000000', amountUnits: 20_000_000, requestId: 'auto-1', minLocal: 1, auto: true });
    expect(store['merchant_settings/u1']).toMatchObject({ momoAuto: false }); expect(bal.available).toBe(50_000_000);
  });
});
