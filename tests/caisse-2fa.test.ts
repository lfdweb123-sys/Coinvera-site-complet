import { describe, expect, it, vi } from 'vitest';
const { store } = vi.hoisted(() => ({ store: {} as Record<string, any> }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ get: async () => ({ exists: p in store, data: () => store[p] }) }) }, adminAuth: { verifyIdToken: async () => ({ uid: 'u1', email: 'a@b.co', email_verified: true, auth_time: 100 }) } }));
import { requireCaisseUser, requireShop } from '@/lib/caisse/shop';
const req = () => new Request('https://x.test', { headers: { Authorization: 'Bearer t' } });
describe('2FA de la caisse (côté serveur)', () => {
  it('sans 2FA : accès normal', async () => { store['caisse_shops/u1'] = { status: 'active' }; await expect(requireShop(req())).resolves.toMatchObject({ uid: 'u1' }); });
  it('2FA active et code non saisi pour cette connexion : tout est refusé', async () => {
    store['caisse_2fa/u1'] = { totpSecret: 'x' };
    await expect(requireShop(req())).rejects.toMatchObject({ status: 403, code: 'mfa_required' });
    store['caisse_mfa/u1'] = { authTime: 99 }; await expect(requireCaisseUser(req())).rejects.toMatchObject({ code: 'mfa_required' });
    store['caisse_mfa/u1'] = { authTime: 100 }; await expect(requireShop(req())).resolves.toMatchObject({ uid: 'u1' });
  });
  it('2FA activée sur coinvera.me : exigée aussi à la caisse', async () => {
    delete store['caisse_2fa/u1']; delete store['caisse_mfa/u1']; store['merchants/u1'] = { twoFactor: true };
    await expect(requireShop(req())).rejects.toMatchObject({ code: 'mfa_required' });
  });
});
