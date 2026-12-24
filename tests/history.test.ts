import { describe, expect, it, vi } from 'vitest';
// Effacer l'historique remboursé : archivage des seules commandes remboursées de CET utilisateur.
const { store } = vi.hoisted(() => ({ store: { smspva_orders: {} as Record<string, any>, smspva_rentals: {} as Record<string, any> } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, audit: async () => {}, notify: async () => {} }));
vi.mock('@/lib/firebase-admin', () => ({ db: { collection: (c: 'smspva_orders' | 'smspva_rentals') => ({ where: (_f: string, _o: string, v: string) => ({ limit: () => ({ get: async () => ({ docs: Object.entries(store[c]).filter(([, d]) => d.merchantId === v).map(([id, d]) => ({ id, data: () => d, ref: { update: async (u: any) => { Object.assign(store[c][id], u); } } })) }) }) }) }) } }));
import { archiveRefunded } from '@/lib/smspva/history';
describe('historique remboursé', () => {
  it('archive uniquement le remboursé de l’utilisateur ; actif, en cours et autres utilisateurs intacts', async () => {
    store.smspva_orders = { a: { merchantId: 'u1', status: 'failed', refunded: true }, b: { merchantId: 'u1', status: 'waiting' }, c: { merchantId: 'u2', status: 'failed', refunded: true }, d: { merchantId: 'u1', status: 'failed', refunded: false } };
    store.smspva_rentals = { r: { merchantId: 'u1', kind: 'rent', status: 'failed', refunded: true }, s: { merchantId: 'u1', kind: 'rent', status: 'active' } };
    expect(await archiveRefunded('u1', 'adm')).toBe(2);
    expect(store.smspva_orders.a.archived).toBe(true); expect(store.smspva_orders.b.archived).toBeUndefined(); expect(store.smspva_orders.c.archived).toBeUndefined(); expect(store.smspva_orders.d.archived).toBeUndefined(); expect(store.smspva_rentals.r.archived).toBe(true); expect(store.smspva_rentals.s.archived).toBeUndefined();
    expect(await archiveRefunded('u1')).toBe(0);
  });
});
