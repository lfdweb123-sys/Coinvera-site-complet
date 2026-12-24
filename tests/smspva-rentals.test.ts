import { beforeEach, describe, expect, it, vi } from 'vitest';
// Faux Firestore en mémoire + faux SMSPVA : vérifie les écritures comptables, les remboursements et les cas d'échec des numéros de vérification (Activation V2), et la classification des erreurs des trois API.
const { store, ref, coll } = vi.hoisted(() => {
  const store: Record<string, any> = {};
  const ref = (p: string): any => ({ path: p, id: p.split('/').pop(), get: async () => ({ exists: p in store, data: () => store[p] }), update: async (u: any) => { store[p] = { ...(store[p] ?? {}), ...u }; }, set: async (u: any) => { store[p] = u; } });
  const coll = (c: string): any => ({ doc: (id = 'a' + Math.random().toString(36).slice(2)) => ref(`${c}/${id}`),
    where: (f: string, _o: string, v: any) => { const fs: [string, any][] = [[f, v]]; const q: any = { where: (f2: string, _o2: string, v2: any) => { fs.push([f2, v2]); return q; }, limit: () => q, get: async () => { const docs = Object.entries(store).filter(([k, d]) => k.startsWith(c + '/') && fs.every(([ff, vv]) => d?.[ff] === vv)).map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })); return { empty: !docs.length, docs }; } }; return q; } });
  return { store, ref, coll };
});
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: ref, collection: coll, runTransaction: async (fn: any) => fn({ get: async (r: any) => r.get(), set: (r: any, u: any, o?: any) => { store[r.path] = o?.merge ? { ...store[r.path], ...u } : u; }, update: (r: any, u: any) => { store[r.path] = { ...store[r.path], ...u }; }, create: (r: any, u: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = u; } }) } }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS' } }));
vi.mock('@/lib/auth', () => ({ HttpError: class extends Error { constructor(public status: number, public code: string, public extra?: any) { super(code); } } }));
const notified: string[] = [], audits: string[] = [], alerts: string[] = []; vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async (_u: string, t: string) => { notified.push(t); }, audit: async (_a: string, action: string) => { audits.push(action); } }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (s: string) => { alerts.push(s); } }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));

import { adminRefundRental, createRental, prolongRental, reconcile, refreshSms, rentalCatalog, release, syncMine, sweepRentals, clearRentalCache } from '@/lib/smspva/rentals';
import { clearCache } from '@/lib/smspva/catalog';

type H = (path: string) => [number, any] | 'throw' | null; let handler: H; const calls: string[] = [];
beforeEach(() => {
  clearCache(); clearRentalCache(); for (const k of Object.keys(store)) delete store[k]; calls.length = 0; notified.length = 0; alerts.length = 0; process.env.SMSPVA_API_KEY = 'k'.repeat(32); delete process.env.SMSPVA_MARKUP_BPS;
  vi.stubGlobal('fetch', async (u: URL) => { const url = new URL(String(u)); calls.push(url.searchParams.get('method') ?? url.pathname); const r = handler(url.pathname + url.search) ?? [404, {}]; if (r === 'throw') throw new Error('timeout'); return new Response(JSON.stringify(r[1]), { status: r[0] }); });
  handler = () => [404, {}];
});
const fund = (m: string, available = 40e6) => { store[`balances/${m}`] = { available, reserved: 0, smspva_reserved: 0 }; };
const bal = (m: string) => store[`balances/${m}`];
const total = (m: string) => (bal(m).available ?? 0) + (bal(m).smspva_reserved ?? 0) + (bal(m).smspva_spent ?? 0);
const entries = () => Object.values(store).filter((e: any) => e?.lines) as any[];
const balanced = () => entries().every(e => e.lines.filter((l: any) => l.dir === 'debit').reduce((a: number, l: any) => a + l.amount, 0) === e.lines.filter((l: any) => l.dir === 'credit').reduce((a: number, l: any) => a + l.amount, 0));
const ok = (data: any) => [200, { status: 1, data }] as [number, any];
const m = (path: string) => new URL('http://x' + path).searchParams.get('method');
const NOW = () => Math.floor(Date.now() / 1000);
const DATA = ok({ services: [{ service: 'opt20', name: 'WhatsApp', totalCount: 9, count: { opA: 5, opB: 4 }, operator_prices: { opA: { total_price: 6, price_day: 1, day_step: 1, procent: 0, procent_days: 0 }, opB: { total_price: 5, price_day: 1, day_step: 1, procent: 0, procent_days: 0 } } }], totalAmount: 9 });
const inp = (ref: string, extra: any = {}) => ({ ref, country: 'UK', service: 'opt20', dtype: 'week' as const, dcount: 1, ...extra });
const CREATED = (extra: any = {}) => ({ id: 555, pnumber: '7350690992', ccode: '+44', service: 'opt20', until: NOW() + 7 * 86400, ...extra });
const base = (path: string): [number, any] | null => m(path) === 'getdataWithProviders' ? DATA : null;

describe('location SMSPVA (semaine / mois)', () => {
  it('catalogue : prix de vente avec marge, opérateur le moins cher en premier', async () => {
    handler = p => base(p);
    const c = await rentalCatalog('UK', 'week', 1);
    expect(c[0]).toMatchObject({ service: 'opt20', priceUsd: '15.00', operators: [{ name: 'opB', priceUsd: '15.00' }, { name: 'opA', priceUsd: '18.00' }] });
  });
  it('achat : réserve, transmet l’opérateur choisi explicitement, règle en revenu, active le numéro', async () => {
    fund('r1'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : m(p) === 'activate' ? ok([{ id: 555 }]) : null);
    const v = await createRental('r1', inp('rrrr0000001'));
    expect(v).toMatchObject({ status: 'active', phone: '+447350690992', priceUsd: '15.00' });
    expect(bal('r1')).toMatchObject({ available: 40e6 - 15e6, smspva_reserved: 0, smspva_spent: 15e6 }); expect(total('r1')).toBe(40e6); expect(balanced()).toBe(true);
    expect(calls).toContain('activate'); expect(store['smspva_rentals/r1_rrrr0000001']).toMatchObject({ providerId: 555, operator: 'opB', activated: true });
  });
  it('double clic (même référence) : une seule location, un seul débit', async () => {
    fund('r2'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }]));
    await createRental('r2', inp('rrrr0000002')); await createRental('r2', inp('rrrr0000002'));
    expect(calls.filter(c => c === 'create').length).toBe(1); expect(bal('r2').smspva_spent).toBe(15e6);
  });
  it('solde insuffisant : rien n’est réservé ni acheté', async () => {
    fund('r3', 5e6); handler = p => base(p) ?? ok({});
    await expect(createRental('r3', inp('rrrr0000003'))).rejects.toMatchObject({ code: 'insufficient_balance' }); expect(calls).not.toContain('create');
  });
  it('NoNumbers (HTTP 200, status 0) : remboursé aussitôt, erreur réelle conservée', async () => {
    fund('r4'); handler = p => base(p) ?? (m(p) === 'create' ? [200, { status: 0, msg: 'NoNumbers' }] : null);
    await expect(createRental('r4', inp('rrrr0000004'))).rejects.toMatchObject({ status: 409, code: 'no_free_phones', extra: { providerError: expect.stringContaining('NoNumbers') } });
    expect(bal('r4')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(store['smspva_rentals/r4_rrrr0000004']).toMatchObject({ status: 'failed', refunded: true }); expect(balanced()).toBe(true);
  });
  it('durée invalide ou service absent de l’offre : refus sans réservation', async () => {
    fund('r5'); handler = p => base(p) ?? null;
    await expect(createRental('r5', inp('rrrr0000005', { dcount: 9 }))).rejects.toMatchObject({ status: 400 });
    await expect(createRental('r5', inp('rrrr0000006', { service: 'zzz' }))).rejects.toMatchObject({ code: 'no_free_phones' }); expect(bal('r5').smspva_reserved).toBe(0);
  });
  it('réponse perdue : fonds gardés en « review », commande retrouvée dans la liste SMSPVA sans doublon', async () => {
    fund('r6'); handler = p => base(p) ?? (m(p) === 'create' ? 'throw' : null);
    const v = await createRental('r6', inp('rrrr0000007')); expect(v.status).toBe('review'); expect(bal('r6')).toMatchObject({ smspva_reserved: 15e6, available: 25e6 });
    store['smspva_rentals/r6_rrrr0000007'].requestedAt = Date.now() - 4 * 60_000;
    handler = p => base(p) ?? (m(p) === 'orders' ? ok([{ id: 900, scode: 'opt20', pnumber: '7350690992', ccode: '+44', until: NOW() + 7 * 86400 - 240, state: 1 }]) : ok([{ id: 900 }]));
    expect(await reconcile('r6_rrrr0000007')).toBe('attached'); expect(store['smspva_rentals/r6_rrrr0000007']).toMatchObject({ status: 'active', providerId: 900 }); expect(balanced()).toBe(true);
  });
  it('réponse perdue, introuvable : remboursement seulement après 20 minutes', async () => {
    fund('r7'); handler = p => base(p) ?? (m(p) === 'create' ? 'throw' : m(p) === 'orders' ? ok([]) : null);
    await createRental('r7', inp('rrrr0000008')); const id = 'r7_rrrr0000008';
    expect(await reconcile(id)).toBe('pending'); expect(bal('r7').smspva_reserved).toBe(15e6);
    store['smspva_rentals/' + id].requestedAt = Date.now() - 21 * 60_000; expect(await reconcile(id)).toBe('released');
    expect(bal('r7')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(await release(id, 'x')).toBe(false);
  });
  it('une commande SMSPVA déjà attribuée à une autre location n’est jamais réattribuée', async () => {
    fund('r8'); fund('r9'); store['smspva_rentals/r9_other'] = { merchantId: 'r9', kind: 'rent', status: 'active', providerId: 900 };
    handler = p => base(p) ?? (m(p) === 'create' ? 'throw' : m(p) === 'orders' ? ok([{ id: 900, scode: 'opt20', until: NOW() + 7 * 86400 }]) : null);
    await createRental('r8', inp('rrrr0000009')); expect(await reconcile('r8_rrrr0000009')).toBe('pending'); expect(store['smspva_rentals/r8_rrrr0000009'].providerId).toBeUndefined();
  });
  it('synchronisation : échéance mise à jour, SMS rangés, expiration détectée', async () => {
    fund('s1'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('s1', inp('ssss0000001'));
    const until = NOW() + 9 * 86400;
    handler = p => m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until, canprolong: true, hasnewsms: true, state: 1 }]) : m(p) === 'sms' ? ok({ SmsList: [{ text: 'code 123', sender: 'WA', date: 10 }, { text: 'older', sender: 'WA', date: 5 }], OtherSms: [] }) : ok([{ id: 555 }]);
    await syncMine('s1'); const d = store['smspva_rentals/s1_ssss0000001']; expect(d.until).toBe(until); expect(d.messages[0].text).toBe('code 123'); expect(d.hasNewSms).toBe(false);
    handler = p => m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: NOW() - 10, canprolong: false }]) : null; await syncMine('s1'); expect(store['smspva_rentals/s1_ssss0000001'].status).toBe('expired');
  });
  it('SMS : seul le propriétaire peut les relire', async () => {
    fund('s2'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('s2', inp('ssss0000002'));
    await expect(refreshSms('intrus', 's2_ssss0000002')).rejects.toMatchObject({ status: 404 });
    handler = p => m(p) === 'sms' ? ok({ SmsList: [{ text: 'hello', sender: 'X', date: 1 }] }) : ok([{ id: 555 }]); expect((await refreshSms('s2', 's2_ssss0000002')).messages[0].text).toBe('hello');
  });
  it('prolongation : prix lu chez SMSPVA, réservé, une seule fois, réglé, échéance repoussée', async () => {
    fund('p1'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('p1', inp('pppp0000001')); const rid = 'p1_pppp0000001'; const nu = NOW() + 14 * 86400;
    handler = p => m(p) === 'get_prolong_price' ? ok({ price: 2 }) : m(p) === 'prolong' ? ok({}) : m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: nu, canprolong: true }]) : null;
    const v = await prolongRental('p1', rid, { ref: 'pppp0000002', dtype: 'week', dcount: 1 }); await prolongRental('p1', rid, { ref: 'pppp0000002', dtype: 'week', dcount: 1 });
    expect(calls.filter(c => c === 'prolong').length).toBe(1); expect(v.until).toBe(nu * 1000); expect(bal('p1')).toMatchObject({ smspva_reserved: 0, smspva_spent: 15e6 + 6e6 }); expect(balanced()).toBe(true);
    expect(calls.find((_c, i) => calls[i] === 'get_prolong_price')).toBeDefined();
  });
  it('prolongation refusée (status 0) : remboursée ; réponse perdue : remboursée après 10 min si l’échéance n’a pas bougé', async () => {
    fund('p2'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('p2', inp('pppp0000003')); const rid = 'p2_pppp0000003';
    handler = p => m(p) === 'get_prolong_price' ? ok({ price: 2 }) : m(p) === 'prolong' ? [200, { status: 0, msg: 'Cannot prolong' }] : m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: NOW() + 7 * 86400, canprolong: true }]) : null;
    await expect(prolongRental('p2', rid, { ref: 'pppp0000004', dtype: 'week', dcount: 1 })).rejects.toMatchObject({ extra: { providerError: expect.stringContaining('Cannot prolong') } }); expect(bal('p2').smspva_reserved).toBe(0);
    handler = p => m(p) === 'get_prolong_price' ? ok({ price: 2 }) : m(p) === 'prolong' ? 'throw' : m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: store['smspva_rentals/' + rid].until, canprolong: true }]) : null;
    await prolongRental('p2', rid, { ref: 'pppp0000005', dtype: 'week', dcount: 1 }); expect(bal('p2').smspva_reserved).toBe(6e6);
    store['smspva_rentals/p2_pppp0000005'].requestedAt = Date.now() - 11 * 60_000; expect(await sweepRentals()).toMatchObject({ errors: 0 });
    expect(bal('p2')).toMatchObject({ smspva_reserved: 0, available: 40e6 - 15e6 }); expect(balanced()).toBe(true);
  });
  it('prolongation : refusée si SMSPVA indique canprolong=false ou si la limite canprolonguntil serait dépassée', async () => {
    fund('p4'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('p4', inp('pppp0000009')); const rid = 'p4_pppp0000009', u = NOW() + 7 * 86400;
    handler = p => m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: u, canprolong: false }]) : ok({ price: 2 });
    await expect(prolongRental('p4', rid, { ref: 'pppp0000010', dtype: 'week', dcount: 1 })).rejects.toMatchObject({ code: 'rental_not_prolongable' });
    handler = p => m(p) === 'orders' ? ok([{ id: 555, scode: 'opt20', until: u, canprolong: true, canprolonguntil: u + 3 * 86400 }]) : ok({ price: 2 });
    await expect(prolongRental('p4', rid, { ref: 'pppp0000011', dtype: 'week', dcount: 1 })).rejects.toMatchObject({ code: 'rental_prolong_too_long' }); expect(bal('p4').smspva_reserved).toBe(0); expect(calls).not.toContain('prolong');
  });
  it('remboursement admin : location réglée remboursée une seule fois, écritures équilibrées', async () => {
    fund('a1'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : m(p) === 'delete' ? ok({ id: 555 }) : ok([{ id: 555 }])); await createRental('a1', inp('aaaa0000001')); const id = 'a1_aaaa0000001';
    expect(await adminRefundRental('adm', id)).toEqual({ done: true, providerDeleted: true });
    expect(bal('a1')).toMatchObject({ available: 40e6, smspva_spent: 0, smspva_reserved: 0 }); expect(store['smspva_rentals/' + id]).toMatchObject({ status: 'failed', refunded: true }); expect(balanced()).toBe(true);
    expect((await adminRefundRental('adm', id)).done).toBe(false); expect(bal('a1').available).toBe(40e6);
  });
  it('remboursement admin : location en « review » libérée ; location inconnue refusée', async () => {
    fund('a2'); handler = p => base(p) ?? (m(p) === 'create' ? 'throw' : null); await createRental('a2', inp('aaaa0000002'));
    expect((await adminRefundRental('adm', 'a2_aaaa0000002')).done).toBe(true); expect(bal('a2')).toMatchObject({ available: 40e6, smspva_reserved: 0 });
    await expect(adminRefundRental('adm', 'nope')).rejects.toMatchObject({ status: 404 });
  });
  it('prolongation d’une location d’autrui ou expirée : refusée', async () => {
    fund('p3'); handler = p => base(p) ?? (m(p) === 'create' ? ok(CREATED()) : ok([{ id: 555 }])); await createRental('p3', inp('pppp0000006'));
    await expect(prolongRental('intrus', 'p3_pppp0000006', { ref: 'pppp0000007', dtype: 'week', dcount: 1 })).rejects.toMatchObject({ status: 404 });
    store['smspva_rentals/p3_pppp0000006'].status = 'expired'; await expect(prolongRental('p3', 'p3_pppp0000006', { ref: 'pppp0000008', dtype: 'week', dcount: 1 })).rejects.toMatchObject({ status: 409 });
  });
});
