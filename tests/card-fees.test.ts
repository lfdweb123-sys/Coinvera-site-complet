import { beforeEach, describe, expect, it, vi } from 'vitest';
// Frais de cartes : mensuel, annuel sans KYC, usage (paiement/refus/3DS/Apple Pay), déblocage, impayés → blocage, remboursement. Idempotent, double entrée.
const { store, calls } = vi.hoisted(() => ({ store: {} as Record<string, any>, calls: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p], id: p.split('/').pop() }),
    set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; } });
  const col = (c: string, filters: [string, string, any][] = []): any => ({ where: (f: string, op: string, v: any) => col(c, [...filters, [f, op, v]]), limit: () => col(c, filters),
    get: async () => { const docs = Object.entries(store).filter(([k]) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).filter(([, d]) => filters.every(([f, op, v]) => op === '==' ? d[f] === v : op === 'in' ? v.includes(d[f]) : true)).map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: doc(k) })); return { docs, size: docs.length, empty: !docs.length }; }, doc: (id: string) => doc(`${c}/${id}`) });
  return { db: { doc, collection: (c: string) => col(c), runTransaction: async (f: any) => f({ get: async (r: any) => r.get(), set: (r: any, d: any, o?: any) => r.set(d, o), update: (r: any, d: any) => r.update(d), create: (r: any, d: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = d; } }) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async () => {}, audit: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/cards/cryptoinfra', () => ({ ci: async (m: string, p: string) => { calls.push(`${m} ${p}`); return { status: 200, data: {} }; } }));
vi.mock('@/lib/cards/holder', () => ({ requireHolder: async () => ({ externalId: 'ext' }), getHolder: async () => ({ registered: true, externalId: 'ext' }), readKyc: async () => 'approved' }));
vi.mock('@/lib/cards/catalog', () => ({ products: async () => [{ code: 'KYC', requires_kyc: true }, { code: 'PRIV', requires_kyc: false }] }));
import { charge, classify, chargeUsage, collectDue, dueOf, refundFee, runPeriodic, DAY, MONTH, YEAR } from '@/lib/cards/fees';
const bal = (u = 'u1') => store[`balances/${u}`];
const fund = (available: number, credit = 0) => { store['balances/u1'] = { available, card_credit: credit }; };
const entries = () => Object.entries(store).filter(([k]) => k.startsWith('ledger_entries/'));
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; calls.length = 0; });
describe('prélèvement des frais de carte', () => {
  it('prélève le crédit cartes puis le solde, écriture équilibrée, une seule fois', async () => {
    fund(5e6, 0.5e6);
    expect(await charge({ key: 'k1', uid: 'u1', cardId: 1, kind: 'monthly', amount: 1.2e6 })).toBe('paid');
    expect(bal()).toMatchObject({ card_credit: 0, available: 4.3e6 });
    expect(await charge({ key: 'k1', uid: 'u1', cardId: 1, kind: 'monthly', amount: 1.2e6 })).toBe('paid');   // rejeu : aucun second prélèvement
    expect(bal().available).toBe(4.3e6); expect(entries().length).toBe(1);
    const lines = entries()[0][1].lines as any[]; const d = lines.filter(l => l.dir === 'debit').reduce((a, l) => a + l.amount, 0), c = lines.filter(l => l.dir === 'credit').reduce((a, l) => a + l.amount, 0); expect(d).toBe(c);
    expect(lines.find(l => l.account === 'central:funds').amount).toBe(1e6);       // coût CryptoInfra
    expect(lines.find(l => l.account === 'platform:revenue').amount).toBe(0.2e6);  // marge
  });
  it('solde insuffisant : créance « due », reprise ensuite quand le solde arrive', async () => {
    fund(0.5e6); expect(await charge({ key: 'k2', uid: 'u1', cardId: 1, kind: 'monthly', amount: 1.2e6 })).toBe('due');
    expect(bal().available).toBe(0.5e6); expect((await dueOf('u1')).count).toBe(1);
    fund(3e6); expect(await collectDue('u1')).toEqual({ paid: 1, due: 0 }); expect(bal().available).toBe(1.8e6); expect((await dueOf('u1')).count).toBe(0);
  });
  it('remboursement d’un frais payé : rendu à l’identique, une seule fois', async () => {
    fund(3e6); await charge({ key: 'u', uid: 'u1', cardId: 1, kind: 'unblock', amount: 2.5e6 }); expect(bal().available).toBe(0.5e6);
    await refundFee('u'); await refundFee('u'); expect(bal().available).toBe(3e6);
  });
});
describe('frais d’usage', () => {
  it('classe paiement, refus, 3-D Secure et portefeuilles mobiles', () => {
    expect(classify({ transType: 170, transStatus: 2 })).toEqual({ main: 'payment', wallet: null });
    expect(classify({ transType: 170, transStatus: 3 })).toEqual({ main: 'decline', wallet: null });
    expect(classify({ transType: 170, transStatus: 2, walletType: 'Apple Pay' }).wallet).toBe('applepay');
    expect(classify({ transType: 170, transStatus: 2, payWith: 'Google Pay' }).wallet).toBe('googlepay');
    expect(classify({ transType: 999, eventType: '3ds' }).main).toBe('threeds');
    expect(classify({ transType: 171, transStatus: 2 }).main).toBeNull();
  });
  it('un paiement Apple Pay de 100 $ : frais de paiement + 0,40 % ; un rejeu du webhook ne refacture pas', async () => {
    fund(10e6); const t = { id: 'T1', transType: 170, transStatus: 2, transCurrency: 'USD', transCurrencyAmt: '100', walletType: 'apple pay' };
    await chargeUsage('u1', 1, t); await chargeUsage('u1', 1, t);
    expect(bal().available).toBe(10e6 - 0.3e6 - 0.4e6); expect(entries().length).toBe(2);
  });
  it('refus : frais de refus ; sans identifiant de transaction : rien n’est facturé', async () => {
    fund(10e6); await chargeUsage('u1', 1, { id: 'T2', transType: 170, transStatus: 3 }); expect(bal().available).toBe(9.7e6);
    expect(await chargeUsage('u1', 1, { transType: 170, transStatus: 2 })).toEqual([]); expect(bal().available).toBe(9.7e6);
  });
});
describe('facturation périodique', () => {
  const NOW = 1_800_000_000_000;
  it('première passe : aucune rétro-facturation, échéance future enregistrée', async () => {
    fund(50e6); store['card_items/1'] = { merchantId: 'u1', status: 'active', productCode: 'KYC', issuedAt: new Date(NOW - 100 * DAY).toISOString() };
    const r = await runPeriodic(NOW); expect(r.monthly).toBe(0); expect(store['card_items/1'].feeNextAt).toBeGreaterThan(NOW); expect(store['card_items/1'].feeNextAt - NOW).toBeLessThanOrEqual(MONTH);
    expect(store['card_items/1'].annualNextAt).toBeUndefined();   // carte avec KYC : pas de renouvellement annuel
  });
  it('mensuel dû : facturé une fois par échéance, échéance avancée de 30 jours', async () => {
    fund(50e6); store['card_items/1'] = { merchantId: 'u1', status: 'active', productCode: 'KYC', feeNextAt: NOW - 1000 };
    expect((await runPeriodic(NOW)).monthly).toBe(1); expect(bal().available).toBe(48.8e6); expect(store['card_items/1'].feeNextAt).toBe(NOW - 1000 + MONTH);
    await runPeriodic(NOW); expect(bal().available).toBe(48.8e6);
  });
  it('carte sans KYC : renouvellement annuel de 155 $ à l’échéance', async () => {
    fund(500e6); store['card_items/2'] = { merchantId: 'u1', status: 'active', productCode: 'PRIV', feeNextAt: NOW + DAY, annualNextAt: NOW - 1000 };
    expect((await runPeriodic(NOW)).annual).toBe(1); expect(bal().available).toBe(345e6); expect(store['card_items/2'].annualNextAt).toBe(NOW - 1000 + YEAR);
  });
  it('carte fermée ou en cours de fermeture : plus facturée', async () => {
    fund(50e6); store['card_items/3'] = { merchantId: 'u1', status: 'closed', productCode: 'KYC', feeNextAt: NOW - 1000 }; store['card_items/4'] = { merchantId: 'u1', status: 'active', closeRequestedAt: 1, productCode: 'KYC', feeNextAt: NOW - 1000 };
    expect((await runPeriodic(NOW)).monthly).toBe(0); expect(bal().available).toBe(50e6);
  });
  it('impayé : pas de blocage pendant le délai de grâce, blocage après 7 jours, déblocage automatique dès le règlement', async () => {
    fund(0); store['card_items/5'] = { merchantId: 'u1', status: 'active', productCode: 'KYC', feeNextAt: NOW - 1000 };
    let r = await runPeriodic(NOW); expect(r.blocked).toBe(0); expect((await dueOf('u1')).count).toBe(1);
    r = await runPeriodic(NOW + 8 * DAY); expect(r.blocked).toBe(1); expect(calls).toContain('POST /v1/cards/5/freeze'); expect(store['card_items/5'].feeBlockedAt).toBeTruthy();
    fund(10e6); r = await runPeriodic(NOW + 9 * DAY); expect(r.unblocked).toBe(1); expect(calls).toContain('POST /v1/cards/5/unfreeze'); expect(store['card_items/5'].feeBlockedAt).toBeNull();
  });
});
