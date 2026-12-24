import { beforeEach, describe, expect, it, vi } from 'vitest';
// « Mes numéros » : regroupe les commandes de tous les fournisseurs, uniquement celles de l'utilisateur.
const { store } = vi.hoisted(() => ({ store: {} as Record<string, Record<string, any>> }));
vi.mock('@/lib/firebase-admin', () => ({ db: { collection: (c: string) => ({ where: (_f: string, _o: string, v: string) => ({ limit: () => ({ get: async () => ({ docs: Object.entries(store[c] ?? {}).filter(([, d]) => d.merchantId === v).map(([id, d]) => ({ id, data: () => d })) }) }) }) }), doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }), runTransaction: async () => null } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async () => {}, audit: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));
import { listMyNumbers } from '@/lib/mes-numeros';
import { USER_GROUPS } from '@/lib/menus';
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; delete process.env.SMSPVA_API_KEY; });
describe('Mes numéros', () => {
  it('regroupe les quatre sources, triées du plus récent au plus ancien, sans les numéros des autres', async () => {
    store.smspva_orders = { a1: { merchantId: 'u1', kind: 'buy', service: 'opt20', country: '44', status: 'received', phone: '447350690992', code: '123456', chargeUnits: 3e6, requestedAt: 4000 }, a2: { merchantId: 'autre', status: 'received', requestedAt: 9000 } };
    store.smspva_rentals = { r1: { merchantId: 'u1', kind: 'rent', service: 'opt20', serviceName: 'WhatsApp', country: 'UK', dtype: 'week', dcount: 1, status: 'active', pnumber: '7350690992', ccode: '+44', until: 9_999_999_999, chargeUnits: 15e6, requestedAt: 3000 }, r2: { merchantId: 'u1', kind: 'prolong', status: 'done', requestedAt: 3500 } };
    store.fivesim_orders = { f1: { merchantId: 'u1', service: 'whatsapp', country: 'england', status: 'failed', refunded: true, chargeUnits: 2e6, requestedAt: 2000 } };
    store.proxnum_orders = { p1: { merchantId: 'u1', kind: 'rental', status: 'confirmed', phone: '33123', chargeUnits: 5e6, createdAtMs: 1000 }, p2: { merchantId: 'u1', kind: 'extend', status: 'confirmed', createdAtMs: 5000 } };
    const l = await listMyNumbers('u1');
    expect(l.map(x => x.id)).toEqual(['a1', 'r1', 'f1', 'p1']);
    expect(l[0]).toMatchObject({ source: 'smspva', status: 'done', code: '123456', priceUsd: 3 });
    expect(l[1]).toMatchObject({ source: 'smspva_rental', type: 'rental', phone: '+447350690992', status: 'active', priceUsd: 15 });
    expect(l[2]).toMatchObject({ source: 'whatsapp_telegram', status: 'failed', refunded: true });
    expect(l[3]).toMatchObject({ source: 'proxnum', type: 'rental', status: 'active', phone: '+33123' });
  });
  it('une source en panne n’empêche pas d’afficher les autres', async () => {
    store.proxnum_orders = { p1: { merchantId: 'u1', kind: 'virtual', status: 'reserved', createdAtMs: 1 } };
    expect((await listMyNumbers('u1')).length).toBe(1);
  });
  it('le menu « Mes numéros » est juste avant « Balances »', () => {
    const t = USER_GROUPS.find(g => g.title === 'Vue d’ensemble')!.items.map(i => i[0]); expect(t.slice(-5)).toEqual(['/payments', '/comptes-bancaires', '/compte-bloque', '/mes-cartes', '/mes-numeros']);
  });
});
