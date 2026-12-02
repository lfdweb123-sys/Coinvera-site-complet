import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ docs: new Map<string, any>() }));
vi.mock('@/lib/firebase-admin', () => ({ db: {
  doc: (p: string) => ({ path: p, set: async (v: any) => void h.docs.set(p, v), get: async () => ({ data: () => h.docs.get(p) }) }),
  collection: () => ({ where: () => ({ limit: () => ({ get: async () => ({ empty: !h.docs.has('passkeys/p1') }) }) }) }),
  runTransaction: async (fn: any) => fn({ get: async (r: any) => ({ data: () => h.docs.get(r.path) }), delete: (r: any) => void h.docs.delete(r.path) }) } }));
import { cleanName, origins, putChallenge, requirePasskeyConfirm, rpID, takeChallenge } from '@/lib/passkey';
beforeEach(() => h.docs.clear());
describe('passkey', () => {
  it('domaine : sans « www », origines du site acceptées', () => { expect(rpID()).toBe('coinvera.me'); expect(origins()).toContain('https://www.coinvera.me'); expect(origins()).toContain('https://coinvera.me'); });
  it('nom d’appareil nettoyé', () => { expect(cleanName('  <b>Pixel</b>\n ')).toBe('bPixel/b'); expect(cleanName('')).toBe('Mon appareil'); expect(cleanName('x'.repeat(80)).length).toBe(40); });
  it('défi à usage unique', async () => { const id = await putChallenge('abc', 'login'); expect(await takeChallenge(id, 'login')).toBe('abc'); await expect(takeChallenge(id, 'login')).rejects.toMatchObject({ code: 'passkey_challenge_invalid' }); });
  it('défi : mauvais type, mauvais utilisateur ou expiré = refus (et consommé)', async () => {
    const a = await putChallenge('c1', 'register', 'u1'); await expect(takeChallenge(a, 'login')).rejects.toBeTruthy();
    const b = await putChallenge('c2', 'register', 'u1'); await expect(takeChallenge(b, 'register', 'u2')).rejects.toBeTruthy(); expect(h.docs.size).toBe(0);
    const c = await putChallenge('c3', 'login'); h.docs.get(`passkey_challenges/${c}`).exp = Date.now() - 1; await expect(takeChallenge(c, 'login')).rejects.toBeTruthy();
    const d = await putChallenge('c4', 'register', 'u1'); expect(await takeChallenge(d, 'register', 'u1')).toBe('c4');
  });
  it('confirmation : sans option ou sans appareil = aucune exigence ; avec option = 5 min', async () => {
    const u = (on: boolean) => ({ uid: 'u1', merchant: { passkeyConfirm: on } });
    await requirePasskeyConfirm(u(false));                       // option coupée
    await requirePasskeyConfirm(u(true));                        // aucun appareil : jamais de blocage sans issue
    h.docs.set('passkeys/p1', { uid: 'u1' });
    await expect(requirePasskeyConfirm(u(true))).rejects.toMatchObject({ code: 'passkey_confirm_required' });
    h.docs.set('passkey_confirm/u1', { at: Date.now() - 6 * 60_000 }); await expect(requirePasskeyConfirm(u(true))).rejects.toBeTruthy();
    h.docs.set('passkey_confirm/u1', { at: Date.now() - 60_000 }); await requirePasskeyConfirm(u(true));
  });
});
