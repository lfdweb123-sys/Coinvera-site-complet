import { beforeEach, describe, expect, it, vi } from 'vitest';
// Domaines et e-mail : prix sans perte, débit unique, attente en cas de doute, isolation entre clients. Aucun appel réel au fournisseur.
const { store, bal, prov } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, prov: { calls: [] as string[], order: async (): Promise<any> => ({ status: 'completed', subscription_id: 'sub1', total: 1199 }) } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; } });
  const col = (n: string) => ({ add: async (v: any) => { store[`${n}/${Math.random()}`] = v; }, where: (k: string, _o: string, v: any) => ({ get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(n + '/') && store[p][k] === v).map(p => ({ id: p.split('/')[1], data: () => store[p] })) }) }) });
  return { db: { doc, collection: col, runTransaction: async (f: any) => f({ get: (r: any) => r.get(), set: (r: any, v: any) => { store[r.path] = v; }, create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: (_t: any, _i: string, _u: string, _ty: string, lines: any[]) => { const sum = (d: string) => lines.filter(l => l.dir === d).reduce((s, l) => s + l.amount, 0); expect(sum('debit')).toBe(sum('credit')); } }));
vi.mock('@/lib/audit', () => ({ notify: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/hosting/config', async () => { const real = await vi.importActual<any>('@/lib/hosting/config'); return { ...real, hostingConfig: async () => ({ ...real.HOSTING_DEFAULTS, on: true, authorized: true, tokenEnc: 'x' }) }; });
vi.mock('@/lib/hosting/api', () => {
  class HostError extends Error { constructor(public status: number, public detail: string, public fields: string[] = []) { super('host_error'); } }
  class HostUnknown extends Error {}
  const price = { id: 'hostingercom-domain-com-usd-1y', currency: 'USD', price: 1599, first_period_price: 999, period: 1, period_unit: 'year' };
  return { HostError, HostUnknown, mailApi: async () => ({}), catalog: async () => [], priceItem: async (id: string) => (id === price.id ? price : null),
    host: async (m: string, p: string, b?: any) => { prov.calls.push(`${m} ${p}`);
      if (p.endsWith('/availability')) return b.tlds.map((t: string) => ({ domain: `${b.domain}.${t}`, is_available: true, is_premium: false, restriction: null }));
      if (p.endsWith('/whois')) return { id: 7 };
      if (m === 'POST' && p.endsWith('/portfolio')) return prov.order();
      return {}; } };
});
import { buyDomain, ownedDomain, search } from '@/lib/hosting/domains';
import { assertDomain } from '@/lib/hosting/mail';
import { HostError, HostUnknown } from '@/lib/hosting/api';
import { HOSTING_DEFAULTS, hostingPrice } from '@/lib/hosting/config';
const owner = { firstName: 'A', lastName: 'B', email: 'a@b.co', dial: '229', phone: '97000000', address: 'rue 1', city: 'Cotonou', state: 'Littoral', zip: '01', country: 'BJ', organization: false };
const buy = (uid = 'u1', requestId = 'r'.repeat(16)) => buyDomain(uid, { domain: 'exemple.com', requestId, maxUnits: 100_000_000, autoRenew: false, owner });
const price = hostingPrice(999, HOSTING_DEFAULTS).priceUnits;
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; bal.available = 100_000_000; prov.calls.length = 0; prov.order = async () => ({ status: 'completed', subscription_id: 'sub1', total: 1199 }); });
describe('prix', () => {
  it('couvre le prix hors taxe, la taxe et la marge', () => { for (const c of [99, 999, 4999]) { const p = hostingPrice(c, HOSTING_DEFAULTS); expect(p.costUnits).toBeGreaterThanOrEqual(c * 12_000); expect(p.priceUnits - p.costUnits).toBeGreaterThanOrEqual(2_000_000); } });
  it('ne propose que les extensions présentes au catalogue', async () => { const r = await search('exemple', { ...HOSTING_DEFAULTS, tlds: ['com', 'net'] }); expect(r.map(x => x.available)).toEqual([true, false]); });
});
describe('achat de domaine', () => {
  it('débite une fois et coupe le renouvellement automatique du fournisseur', async () => {
    expect(await buy()).toEqual({ status: 'done' }); await buy();
    expect(prov.calls.filter(c => c === 'POST /api/domains/v1/portfolio')).toHaveLength(1); expect(bal).toMatchObject({ available: 100_000_000 - price, hosting_reserved: 0, hosting_spent: price });
    expect(prov.calls.some(c => c.includes('auto-renewal/disable'))).toBe(true);
  });
  it('refus certain : remboursé', async () => { prov.order = async () => { throw new HostError(422, 'no'); }; expect(await buy()).toEqual({ status: 'failed' }); expect(bal).toMatchObject({ available: 100_000_000, hosting_reserved: 0 }); });
  it('paiement en attente ou réponse perdue : montant gardé, vérification manuelle', async () => {
    prov.order = async () => ({ _accepted: true, status: 'payment_initiated' }); expect(await buy()).toEqual({ status: 'manual' }); expect(bal.hosting_reserved).toBe(price);
    for (const k of Object.keys(store)) delete store[k]; bal.available = 100_000_000; bal.hosting_reserved = 0; prov.order = async () => { throw new HostUnknown('x'); }; expect(await buy()).toEqual({ status: 'manual' }); expect(bal.hosting_reserved).toBe(price);
  });
  it('solde insuffisant : rien n’est commandé', async () => { bal.available = 1; await expect(buy()).rejects.toMatchObject({ code: 'insufficient_balance' }); expect(prov.calls).not.toContain('POST /api/domains/v1/portfolio'); });
  it('un autre client ne peut ni voir, ni racheter, ni rattacher ce domaine', async () => {
    await buy(); await expect(ownedDomain('u2', 'exemple.com')).rejects.toMatchObject({ code: 'not_found' }); await expect(buy('u2', 's'.repeat(16))).rejects.toMatchObject({ code: 'domain_unavailable' });
    await expect(assertDomain('u2', 'exemple.com')).rejects.toMatchObject({ code: 'domain_not_verified' }); await expect(assertDomain('u1', 'exemple.com')).resolves.toBeUndefined();
  });
});
