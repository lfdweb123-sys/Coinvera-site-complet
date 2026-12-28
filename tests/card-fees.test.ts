import { beforeEach, describe, expect, it, vi } from 'vitest';
// Frais de cartes : reprise des prélèvements du prestataire, refacturation avec marge, impayés → blocage. Idempotent, double entrée.
const { store, calls, upstream, alerts } = vi.hoisted(() => ({ store: {} as Record<string, any>, calls: [] as string[], upstream: { charges: [] as any[] }, alerts: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p], id: p.split('/').pop() }),
    create: async (d: any) => { if (p in store) throw new Error('exists'); store[p] = d; }, set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; } });
  const col = (c: string, filters: [string, string, any][] = []): any => ({ where: (f: string, op: string, v: any) => col(c, [...filters, [f, op, v]]), limit: () => col(c, filters),
    get: async () => { const docs = Object.entries(store).filter(([k]) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).filter(([, d]) => filters.every(([f, op, v]) => op === '==' ? d[f] === v : op === 'in' ? v.includes(d[f]) : true)).map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: doc(k) })); return { docs, size: docs.length, empty: !docs.length }; }, doc: (id: string) => doc(`${c}/${id}`) });
  return { db: { doc, collection: (c: string) => col(c), runTransaction: async (f: any) => f({ get: async (r: any) => r.get(), set: (r: any, d: any, o?: any) => r.set(d, o), update: (r: any, d: any) => r.update(d), create: (r: any, d: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = d; } }) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async () => {}, audit: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (t: string) => { alerts.push(t); } }));
vi.mock('@/lib/cards/holder', () => ({ requireHolder: async () => ({ externalId: 'ext' }) }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/cards/cryptoinfra', () => ({ ci: async (m: string, p: string) => { calls.push(`${m} ${p}`); return { status: 200, data: p === '/v1/cards/wallet/charges' ? { charges: upstream.charges } : {} }; } }));
import { charge, collectDue, dueOf, runPeriodic, syncCharges, DAY } from '@/lib/cards/fees';
const bal = (u = 'u1') => store[`balances/${u}`];
const fund = (available: number, credit = 0) => { store['balances/u1'] = { available, card_credit: credit }; };
const entries = () => Object.entries(store).filter(([k]) => k.startsWith('ledger_entries/'));
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; calls.length = 0; upstream.charges = []; alerts.length = 0; });
describe('prélèvement des frais de carte', () => {
  it('prélève le crédit cartes puis le solde, écriture équilibrée, une seule fois', async () => {
    fund(5e6, 0.5e6);
    expect(await charge({ key: 'k1', uid: 'u1', cardId: 1, kind: 'usage', amount: 1.2e6, cost: 1e6 })).toBe('paid');
    expect(bal()).toMatchObject({ card_credit: 0, available: 4.3e6 });
    expect(await charge({ key: 'k1', uid: 'u1', cardId: 1, kind: 'usage', amount: 1.2e6, cost: 1e6 })).toBe('paid');   // rejeu : aucun second prélèvement
    expect(bal().available).toBe(4.3e6); expect(entries().length).toBe(1);
    const lines = entries()[0][1].lines as any[]; const d = lines.filter(l => l.dir === 'debit').reduce((a, l) => a + l.amount, 0), c = lines.filter(l => l.dir === 'credit').reduce((a, l) => a + l.amount, 0); expect(d).toBe(c);
    expect(lines.find(l => l.account === 'central:funds').amount).toBe(1e6);       // coût CryptoInfra
    expect(lines.find(l => l.account === 'platform:revenue').amount).toBe(0.2e6);  // marge
  });
  it('solde insuffisant : créance « due », reprise ensuite quand le solde arrive', async () => {
    fund(0.5e6); expect(await charge({ key: 'k2', uid: 'u1', cardId: 1, kind: 'usage', amount: 1.2e6, cost: 1e6 })).toBe('due');
    expect(bal().available).toBe(0.5e6); expect((await dueOf('u1')).count).toBe(1);
    fund(3e6); expect(await collectDue('u1')).toEqual({ paid: 1, due: 0 }); expect(bal().available).toBe(1.8e6); expect((await dueOf('u1')).count).toBe(0);
  });
});
const NOW = 1_800_000_000_000;
const row = (id: number, amount: string, at: number, extra: object = {}) => ({ id, card_id: 1, amount, kind: 'rail_fee', created_at: new Date(at).toISOString(), ...extra });
describe('reprise des prélèvements', () => {
  beforeEach(() => { store['card_items/1'] = { merchantId: 'u1', status: 'active' }; });
  it('première passe : aucune rétro-facturation', async () => {
    fund(10e6); upstream.charges = [row(1, '0.25', NOW - 1000)];
    expect(await syncCharges(NOW)).toMatchObject({ billed: 0 }); expect(bal().available).toBe(10e6); expect(store['card_fee_meta/charges'].since).toBe(NOW);
  });
  it('refacture chaque nouveau prélèvement une seule fois, avec la marge de 20 %', async () => {
    fund(10e6); store['card_fee_meta/charges'] = { since: NOW }; upstream.charges = [row(2, '0.25', NOW + 1000), row(3, '0.30', NOW + 2000, { kind: 'issuer_shortfall' })];
    expect((await syncCharges(NOW + 5000)).billed).toBe(2); expect((await syncCharges(NOW + 9000)).billed).toBe(0);
    expect(bal().available).toBe(10e6 - 300_000 - 360_000); expect(store['card_fees/ci_2']).toMatchObject({ kind: 'usage', costUnits: 250_000 }); expect(store['card_fees/ci_3'].kind).toBe('shortfall');
  });
  it('prélèvement sans carte d’utilisateur : personne n’est débité, l’admin est alerté une fois', async () => {
    fund(10e6); store['card_fee_meta/charges'] = { since: NOW }; upstream.charges = [row(4, '1', NOW + 1000, { card_id: null, kind: 'fine' })];
    await syncCharges(NOW + 2000); await syncCharges(NOW + 3000); expect(bal().available).toBe(10e6); expect(alerts.length).toBe(1);
  });
  it('impayé : blocage après 7 jours, déblocage automatique dès le règlement', async () => {
    fund(0); store['card_fee_meta/charges'] = { since: NOW - 1 }; upstream.charges = [row(5, '1', NOW)]; store['card_items/5'] = { merchantId: 'u1', status: 'active' };
    let r = await runPeriodic(NOW); expect(r.billed).toBe(1); expect(r.blocked).toBe(0); expect((await dueOf('u1')).count).toBe(1);
    r = await runPeriodic(NOW + 8 * DAY); expect(r.blocked).toBeGreaterThan(0); expect(calls).toContain('POST /v1/cards/5/freeze'); expect(store['card_items/5'].feeBlockedAt).toBeTruthy();
    fund(10e6); r = await runPeriodic(NOW + 9 * DAY); expect(r.unblocked).toBeGreaterThan(0); expect(calls).toContain('POST /v1/cards/5/unfreeze'); expect(store['card_items/5'].feeBlockedAt).toBeNull();
  });
});
