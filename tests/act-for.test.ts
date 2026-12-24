import { describe, expect, it, vi } from 'vitest';
const store: Record<string, any> = { 'admins/a1': { status: 'active', twoFactor: true }, 'merchants/c1': { status: 'active', email: 'c@x.co' }, 'merchants/c2': { status: 'suspended' }, 'merchants/m9': { status: 'active' }, 'mfa_sessions/a1': { authTime: 1 } };
const audits: any[] = [];
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ get: async () => ({ exists: p in store, data: () => store[p] }) }), collection: () => ({ add: async (v: any) => { audits.push(v); } }) }, adminAuth: { verifyIdToken: async (t: string) => (t === 'admin' ? { uid: 'a1', role: 'admin', email_verified: true, auth_time: 1 } : { uid: 'm9', email_verified: true, auth_time: 1 }), getUser: async () => ({ email: 'a@x.co' }) } }));
import { requireAdmin, requireUser } from '@/lib/auth';
import { actAllowed } from '@/lib/act-for';

const req = (token: string, path: string, method = 'GET', target = 'c1') => new Request('http://x' + path, { method, headers: { Authorization: `Bearer ${token}`, 'x-act-for': target } });

describe('vente pour un client', () => {
  it('l’admin agit au nom du client sur les achats, et c’est journalisé', async () => {
    expect(await requireUser(req('admin', '/api/cards/orders', 'POST'))).toMatchObject({ uid: 'c1', role: 'merchant' });
    expect(audits[0]).toMatchObject({ adminUid: 'a1', action: 'merchant.act_for' });
  });
  it('un marchand ne peut jamais agir pour un autre', async () => { await expect(requireUser(req('m', '/api/cards/orders', 'POST'))).rejects.toMatchObject({ code: 'forbidden' }); });
  it('les données sensibles et l’argent sortant restent interdits', async () => {
    for (const p of ['/api/cards/5/reveal', '/api/cards/5/otp', '/api/scarab/cards/x/action', '/api/withdrawals', '/api/payout', '/api/keys']) expect(actAllowed('POST', p) || actAllowed('GET', p)).toBe(false);
    await expect(requireUser(req('admin', '/api/withdrawals', 'POST'))).rejects.toMatchObject({ code: 'forbidden' });
  });
  it('client suspendu ou administrateur : refusé', async () => {
    await expect(requireUser(req('admin', '/api/balance', 'GET', 'c2'))).rejects.toMatchObject({ code: 'account_disabled' });
    await expect(requireUser(req('admin', '/api/balance', 'GET', 'a1'))).rejects.toMatchObject({ code: 'account_disabled' });
  });
  it('les routes d’administration ignorent l’en-tête', async () => { expect(await requireAdmin(req('admin', '/api/admin/list'))).toMatchObject({ uid: 'a1' }); });
});
