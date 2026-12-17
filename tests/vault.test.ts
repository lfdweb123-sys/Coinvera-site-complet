import { beforeEach, describe, expect, it, vi } from 'vitest';
// Compte bloqué : date future immuable, crédit du compartiment bloqué, déblocage à l'échéance seulement (une fois), reçu uniquement si payé.
const { store } = vi.hoisted(() => ({ store: {} as Record<string, any> }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string) => ({ id: p.split('/').pop()!, path: p, get: async () => ({ exists: p in store, data: () => store[p], id: p.split('/').pop() }), set: async (d: any, o?: any) => { store[p] = o?.merge ? { ...(store[p] ?? {}), ...d } : d; }, update: async (d: any) => { store[p] = { ...(store[p] ?? {}), ...d }; } });
  const col = (c: string, f: [string, any][] = []): any => ({ where: (k: string, _o: string, v: any) => col(c, [...f, [k, v]]), limit: () => col(c, f), doc: (id?: string) => doc(`${c}/${id ?? 'n' + Object.keys(store).length}`),
    get: async () => ({ docs: Object.entries(store).filter(([k]) => k.startsWith(c + '/')).filter(([, d]) => f.every(([k, v]) => d[k] === v)).map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d })) }) });
  return { db: { doc, collection: (c: string) => col(c), runTransaction: async (fn: any) => fn({ get: async (r: any) => r.get(), set: (r: any, d: any, o?: any) => r.set(d, o), update: (r: any, d: any) => r.update(d), create: (r: any, d: any) => { store[r.path] = d; } }) } };
});
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock('@/lib/audit', () => ({ notify: async () => {}, audit: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
import { createLock, parseUnlock, release, releaseDue, vaultCredit, lockView } from '@/lib/vault';
import { vaultReceipt } from '@/lib/receipt-events';
const DAY = 86_400_000, iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
describe('date de déblocage', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('refuse le passé, le trop proche et le trop lointain', () => {
    expect(() => parseUnlock('2026-01-01', now)).toThrow(); expect(() => parseUnlock('2026-12-17', now)).toThrow(); expect(() => parseUnlock('2026-12-18', now)).toThrow(); expect(() => parseUnlock('2060-01-01', now)).toThrow(); expect(() => parseUnlock('abc', now)).toThrow(); expect(() => parseUnlock('2027-02-31', now)).toThrow();
  });
  it('accepte une date future', () => { expect(parseUnlock('2027-03-01', now)).toBe(Date.parse('2027-03-01T00:00:00Z')); });
});
describe('compte bloqué', () => {
  const future = iso(Date.now() + 30 * DAY);
  it('création validée', async () => {
    await expect(createLock('u1', { name: 'A', amount: '50', date: future })).rejects.toBeTruthy(); await expect(createLock('u1', { name: 'Awa Kone', amount: '1', date: future })).rejects.toBeTruthy(); await expect(createLock('u1', { name: 'Awa Kone', amount: '50', date: '2020-01-01' })).rejects.toBeTruthy();
    const l = await createLock('u1', { name: 'Awa Kone', amount: '50', date: future }); expect(l).toMatchObject({ status: 'awaiting', depositorName: 'Awa Kone', receipt: false, canRelease: false });
  });
  const lockedAt = (unlockAt: number, status = 'locked') => { store['vault_locks/L1'] = { merchantId: 'u1', depositorName: 'Awa Kone', amountUnits: 50e6, unlockAt, status, createdAt: 1, paidAt: 2, paidVia: { type: 'mobile_money', method: 'MTN', ref: 'R1' }, receiptNo: 'CB-L1' }; store['balances/u1'] = { available: 0, vault_locked: 50e6 }; };
  it('pas de déblocage avant la date, une seule fois après', async () => {
    lockedAt(Date.now() + DAY); expect(await release('L1')).toBe(false); expect(store['balances/u1']).toMatchObject({ available: 0, vault_locked: 50e6 });
    lockedAt(Date.now() - 1000); expect(await release('L1')).toBe(true); expect(await release('L1')).toBe(false); expect(await releaseDue()).toBe(0);
    expect(store['balances/u1']).toMatchObject({ available: 50e6, vault_locked: 0 }); expect(store['vault_locks/L1'].status).toBe('released');
  });
  it('la date n’est jamais modifiée', async () => { const at = Date.now() - 1000; lockedAt(at); await release('L1'); expect(store['vault_locks/L1'].unlockAt).toBe(at); });
  it('un paiement de montant différent ou déjà financé retombe sur le solde disponible', async () => {
    store['vault_locks/L2'] = { merchantId: 'u1', amountUnits: 50e6, status: 'awaiting', unlockAt: 1 };
    const tx = { get: async (r: any) => r.get(), update: (r: any, d: any) => r.update(d) } as any, { db } = await import('@/lib/firebase-admin');
    expect((await vaultCredit(tx, 'L2', 'u1', 40e6, {})).bucket).toBeNull(); expect((await vaultCredit(tx, 'L2', 'u2', 50e6, {})).bucket).toBeNull();
    const ok = await vaultCredit(tx, 'L2', 'u1', 50e6, { type: 'crypto', cur: 'USDT', txid: 'T' }); expect(ok.bucket).toBe('vault_locked'); ok.mark(); void db;
    expect(store['vault_locks/L2']).toMatchObject({ status: 'locked' }); expect((await vaultCredit(tx, 'L2', 'u1', 50e6, {})).bucket).toBeNull();
  });
});
describe('reçu', () => {
  const base = { depositorName: 'Awa Kone', amountUnits: 50e6, unlockAt: Date.parse('2027-03-01'), createdAt: 1 };
  it('aucun reçu tant que rien n’est payé', () => { expect(vaultReceipt('X', { ...base, status: 'awaiting' })).toBeNull(); expect(lockView('X', { ...base, status: 'awaiting' }).receipt).toBe(false); });
  it('reçu complet pour un dépôt payé, signé Coinvera LLC, sans mention de test', () => {
    const r = vaultReceipt('X', { ...base, status: 'locked', paidAt: Date.parse('2026-12-10T10:00:00Z'), paidVia: { type: 'crypto', cur: 'USDT', txid: 'abc123' }, receiptNo: 'CB-X' })!;
    expect(r.signed?.by).toBe('Coinvera LLC'); const t = JSON.stringify(r); expect(t).toContain('Awa Kone'); expect(t).toContain('Cryptomonnaie (USDT)'); expect(t).toContain('abc123'); expect(t).toContain('10 décembre 2026'); expect(t).not.toMatch(/test/i);
  });
});
describe('spécimen admin', () => {
  it('le rendu marque le document comme spécimen', async () => {
    const { renderReceiptPdf } = await import('@/lib/receipt'); const r = vaultReceipt('S', { depositorName: 'X Y', amountUnits: 5e6, unlockAt: 1, createdAt: 1, status: 'locked', paidAt: 1, paidVia: { type: 'crypto', cur: 'USDT', txid: 'E' } })!;
    expect(renderReceiptPdf({ ...r, specimen: true }).toString('latin1')).not.toBe(renderReceiptPdf(r).toString('latin1'));
  });
});
