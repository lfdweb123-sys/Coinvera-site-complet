import { describe, it, expect, vi } from 'vitest';
const store: Record<string, any> = {};
const doc = (p: string) => ({ get: async () => ({ exists: p in store, data: () => store[p] }), set: async (v: any) => { store[p] = v; }, delete: async () => { delete store[p]; } });
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => doc(p) }, adminAuth: { verifyIdToken: async (t: string) => ({ uid: 'u1', auth_time: Number(t) }) } }));
import { POST } from '@/app/api/auth/logout/route';
import { sessionRevoked } from '@/lib/sessions';

const out = (authTime: number) => POST(new Request('http://x/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${authTime}` } }));

describe('déconnexion par session', () => {
  it('ferme la session du tableau de bord sans toucher celle de la caisse', async () => {
    store['mfa_sessions/u1'] = { authTime: 200 };
    expect((await out(100)).status).toBe(200);
    expect(await sessionRevoked('u1', 100)).toBe(true);
    expect(await sessionRevoked('u1', 200)).toBe(false);
    expect(store['mfa_sessions/u1']).toBeDefined();
  });
  it('oublie la double authentification de la session fermée', async () => {
    store['mfa_sessions/u1'] = { authTime: 300 };
    await out(300);
    expect(store['mfa_sessions/u1']).toBeUndefined();
  });
});
