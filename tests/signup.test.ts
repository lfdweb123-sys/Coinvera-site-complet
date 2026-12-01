import { beforeEach, describe, expect, it, vi } from 'vitest';
// Inscription stricte : aucun compte ne doit exister tant que le code n'est pas validé.
const h = vi.hoisted(() => { const s = { users: new Map<string, any>(), created: [] as any[], updated: [] as any[], deleted: [] as string[], sent: [] as any[], profiles: [] as any[], failProfile: false, validCode: '123456' };
  class HttpError extends Error { constructor(public status: number, public code: string) { super(code); } } return { s, HttpError }; });
vi.mock('@/lib/auth', () => ({ HttpError: h.HttpError }));
vi.mock('@/lib/firebase-admin', () => ({ adminAuth: {
  getUserByEmail: async (e: string) => { if (h.s.users.has(e)) return h.s.users.get(e); throw Object.assign(new Error('nf'), { code: 'auth/user-not-found' }); },
  createUser: async (o: any) => { const u = { uid: 'uid_' + (h.s.created.length + 1) }; h.s.created.push(o); h.s.users.set(o.email, u); return u; },
  updateUser: async (uid: string, o: any) => { h.s.updated.push({ uid, ...o }); },
  deleteUser: async (uid: string) => { h.s.deleted.push(uid); } } }));
vi.mock('@/lib/codes', () => ({ issueCode: async (k: string, p: string, email: string) => { h.s.sent.push({ k, p, email }); }, checkCode: async (_k: string, _p: string, c: string) => { if (c !== h.s.validCode) throw new h.HttpError(400, 'code_invalid'); } }));
vi.mock('@/lib/merchant-profile', () => ({ createMerchantProfile: async (...a: any[]) => { if (h.s.failProfile) throw new Error('db'); h.s.profiles.push(a); return true; } }));
import { completeSignup, normEmail, signupKey, startSignup } from '@/lib/signup';
beforeEach(() => { h.s.users.clear(); h.s.created.length = 0; h.s.updated.length = 0; h.s.deleted.length = 0; h.s.sent.length = 0; h.s.profiles.length = 0; h.s.failProfile = false; });
const ok = { email: 'Ada@Example.com', code: '123456', password: 'motdepasse123', fullName: 'Ada L', company: 'ACME' };
describe('inscription stricte par e-mail', () => {
  it('étape 1 : envoie le code, ne crée AUCUN compte', async () => {
    await startSignup({ email: ' Ada@Example.com ', fullName: 'Ada L' });
    expect(h.s.sent).toEqual([{ k: signupKey('ada@example.com'), p: 'verify', email: 'ada@example.com' }]); expect(h.s.created).toHaveLength(0); expect(h.s.profiles).toHaveLength(0);
  });
  it('adresse déjà utilisée : refus, aucun code envoyé', async () => {
    h.s.users.set('ada@example.com', { uid: 'x' }); await expect(startSignup({ email: 'ADA@example.com', fullName: 'Ada' })).rejects.toMatchObject({ code: 'email_in_use' }); expect(h.s.sent).toHaveLength(0);
  });
  it('étape 2 avec un MAUVAIS code : rien n\'est créé', async () => {
    await expect(completeSignup({ ...ok, code: '000000' })).rejects.toMatchObject({ code: 'code_invalid' });
    expect(h.s.created).toHaveLength(0); expect(h.s.profiles).toHaveLength(0);
  });
  it('étape 2 avec le bon code : compte créé, déjà vérifié, profil marchand créé', async () => {
    const r = await completeSignup(ok);
    expect(r.uid).toBe('uid_1'); expect(h.s.created).toEqual([{ email: 'ada@example.com', password: 'motdepasse123', displayName: 'Ada L', emailVerified: true }]);
    expect(h.s.profiles[0]).toEqual(['uid_1', 'ada@example.com', 'Ada L', 'ACME', { emailVerified: true }]);
  });
  it('si le profil ne peut pas être créé, le compte est supprimé (jamais à moitié créé)', async () => {
    h.s.failProfile = true; await expect(completeSignup(ok)).rejects.toThrow('db'); expect(h.s.deleted).toEqual(['uid_1']);
  });
  it('adresse prise entre-temps : refus sans création', async () => {
    h.s.users.set('ada@example.com', { uid: 'x' }); await expect(completeSignup(ok)).rejects.toMatchObject({ code: 'email_in_use' }); expect(h.s.created).toHaveLength(0);
  });
  it('compte Google/GitHub existant : code envoyé, puis mot de passe ajouté au MÊME compte (aucune création)', async () => {
    h.s.users.set('ada@example.com', { uid: 'g1', displayName: 'Ada Google', providerData: [{ providerId: 'google.com' }] });
    await startSignup({ email: 'ada@example.com', fullName: 'Ada' }); expect(h.s.sent).toHaveLength(1);
    const r = await completeSignup(ok);
    expect(r).toEqual({ uid: 'g1', linked: true }); expect(h.s.created).toHaveLength(0);
    expect(h.s.updated).toEqual([{ uid: 'g1', password: 'motdepasse123', emailVerified: true }]);
  });
  it('compte relié : mauvais code = rien ne change', async () => {
    h.s.users.set('ada@example.com', { uid: 'g1', providerData: [{ providerId: 'github.com' }] });
    await expect(completeSignup({ ...ok, code: '000000' })).rejects.toMatchObject({ code: 'code_invalid' }); expect(h.s.updated).toHaveLength(0);
  });
  it('compte avec mot de passe déjà défini, désactivé ou sans fournisseur lisible : refus', async () => {
    for (const u of [{ uid: 'a', providerData: [{ providerId: 'google.com' }, { providerId: 'password' }] }, { uid: 'b', disabled: true, providerData: [{ providerId: 'google.com' }] }, { uid: 'c', providerData: [] }]) {
      h.s.users.set('ada@example.com', u); await expect(startSignup({ email: 'ada@example.com', fullName: 'Ada' })).rejects.toMatchObject({ code: 'email_in_use' });
      await expect(completeSignup(ok)).rejects.toMatchObject({ code: 'email_in_use' });
    } expect(h.s.updated).toHaveLength(0); expect(h.s.sent).toHaveLength(0);
  });
  it('la casse et les espaces ne changent ni l\'adresse ni la clé du code', () => { expect(normEmail('  A@B.Com ')).toBe('a@b.com'); expect(signupKey('A@B.com')).toBe(signupKey(' a@b.COM')); });
});
