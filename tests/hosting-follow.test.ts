import { beforeEach, describe, expect, it, vi } from 'vitest';
// Commandes en attente : finalisées seules, relancées si payées mais non enregistrées, remboursées si rien n'aboutit. Aucun appel réel.
const { store, bal, prov } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, prov: { list: [] as any[], calls: [] as string[] } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; } });
  const col = (n: string): any => ({ where: (k: string, op: string, v: any) => ({ get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(n + '/') && (op === 'in' ? v.includes(store[p][k]) : store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => store[p] })) }) }), get: async () => ({ docs: [] }) });
  return { db: { doc, collection: col, runTransaction: async (f: any) => f({ get: (r: any) => r.get(), set: (r: any, v: any) => { store[r.path] = v; }, create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: () => {} }));
vi.mock('@/lib/audit', () => ({ notify: async () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
vi.mock('@/lib/hosting/config', async () => { const real = await vi.importActual<any>('@/lib/hosting/config'); return { ...real, hostingConfig: async () => ({ ...real.HOSTING_DEFAULTS, on: true, authorized: true, tokenEnc: 'x' }) }; });
vi.mock('@/lib/hosting/api', () => {
  class HostError extends Error { constructor(public status: number, public detail: string, public fields: string[] = []) { super('host_error'); } }
  class HostUnknown extends Error {}
  return { HostError, HostUnknown, mailApi: async () => ({}), catalog: async () => [], priceItem: async () => null,
    host: async (m: string, p: string) => { prov.calls.push(`${m} ${p}`); if (m === 'GET' && p.endsWith('/portfolio')) return prov.list; return {}; } };
});
import { sweepOrders } from '@/lib/hosting/follow';
import { mailRecords } from '@/lib/hosting/domains';
import { MAIL_DNS } from '@/lib/hosting/config';
const order = (age = 0) => { store['hosting_orders/o1'] = { merchantId: 'u1', kind: 'domain', domain: 'exemple.com', status: 'waiting', money: 'reserved', chargeUnits: 5, costUnits: 4, whoisId: 7, createdAtMs: Date.now() - age }; store['hosting_domains/exemple.com'] = { merchantId: 'u1', domain: 'exemple.com', status: 'pending' }; bal.available = 0; bal.hosting_reserved = 5; };
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; prov.list = []; prov.calls.length = 0; });
describe('suivi automatique', () => {
  it('domaine actif : débité une seule fois', async () => { order(); prov.list = [{ domain: 'exemple.com', status: 'active' }]; await sweepOrders(); await sweepOrders(); expect(bal).toMatchObject({ hosting_reserved: 0, hosting_spent: 5 }); expect(store['hosting_domains/exemple.com'].status).toBe('active'); });
  it('payé mais non enregistré : relance sans nouveau paiement', async () => { order(); prov.list = [{ domain: 'exemple.com', status: 'pending_setup' }]; await sweepOrders(); expect(prov.calls).toContain('POST /api/domains/v1/portfolio/exemple.com/setup'); expect(bal.hosting_reserved).toBe(5); });
  it('rien après 48 h : remboursé', async () => { order(49 * 3600_000); await sweepOrders(); expect(bal).toMatchObject({ available: 5, hosting_reserved: 0 }); expect(store['hosting_orders/o1'].status).toBe('failed'); });
  it('lit les enregistrements de messagerie, DMARC compris', () => { const r = mailRecords(MAIL_DNS); expect(r.filter(x => x.type === 'MX')).toHaveLength(2); expect(r.at(-1)).toMatchObject({ name: '_dmarc', content: 'v=DMARC1; p=none', ttl: 3600 }); });
});
