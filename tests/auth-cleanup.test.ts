import { describe, expect, it, vi } from 'vitest';
// Nettoyage : ne supprime QUE les coquilles (e-mail / mot de passe, non vérifiées, > 24 h, sans profil ni compte admin).
const h = vi.hoisted(() => { const old = '2026-11-01T00:00:00Z', fresh = new Date().toUTCString();
  const u = (uid: string, o: any = {}) => ({ uid, emailVerified: false, customClaims: undefined, providerData: [{ providerId: 'password' }], metadata: { creationTime: old }, ...o });
  const users = [u('shell'), u('verified', { emailVerified: true }), u('google', { providerData: [{ providerId: 'google.com' }] }), u('young', { metadata: { creationTime: fresh } }), u('merchant'), u('adminDoc'), u('adminClaim', { customClaims: { role: 'admin' } })];
  return { users, deleted: [] as string[], docs: new Set(['merchants/merchant', 'admins/adminDoc']) }; });
vi.mock('@/lib/cron', () => ({ cronAllowed: () => true }));
vi.mock('@/lib/log', () => ({ info: () => {} }));
vi.mock('@/lib/firebase-admin', () => ({ adminAuth: { listUsers: async () => ({ users: h.users, pageToken: undefined }), deleteUsers: async (ids: string[]) => { h.deleted.push(...ids); return { successCount: ids.length }; } },
  db: { doc: (p: string) => ({ p }), getAll: async (...refs: any[]) => refs.map(r => ({ exists: h.docs.has(r.p) })) } }));
import { GET } from '@/app/api/cron/auth-cleanup/route';
describe('nettoyage des comptes fantômes', () => {
  it('supprime uniquement la coquille non vérifiée, ancienne, sans profil ni compte admin', async () => {
    const r = await (await GET(new Request('http://x'))).json();
    expect(h.deleted).toEqual(['shell']); expect(r).toMatchObject({ ok: true, scanned: 7, removed: 1 });
  });
});
