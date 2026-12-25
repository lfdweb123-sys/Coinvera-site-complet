import { beforeEach, describe, expect, it, vi } from 'vitest';
const verifyIdToken = vi.fn(), getUserByEmail = vi.fn(), requireTurnstile = vi.fn();
vi.mock('@/lib/firebase-admin', () => ({ adminAuth: { verifyIdToken, getUserByEmail }, db: {} }));
vi.mock('@/lib/ratelimit', () => ({ ipOf: () => '1.1.1.1', rateLimit: async () => {} }));
vi.mock('@/lib/codes', () => ({ issueCode: vi.fn() }));
vi.mock('@/lib/log', () => ({ info: () => {} }));
vi.mock('@/lib/turnstile', () => ({ requireTurnstile }));
const call = async (auth?: string) => (await import('@/app/api/auth/reset-request/route')).POST(new Request('http://x/api/auth/reset-request', { method: 'POST', headers: auth ? { Authorization: auth } : {}, body: JSON.stringify({ email: 'a@b.co' }) }));

describe('mot de passe oublié : vérification robot', () => {
  beforeEach(() => { vi.clearAllMocks(); getUserByEmail.mockRejectedValue(new Error('absent')); });
  it('est exigée pour un visiteur', async () => {
    const { HttpError } = await import('@/lib/auth');
    requireTurnstile.mockRejectedValue(new HttpError(400, 'captcha_invalid'));
    expect((await call()).status).toBe(400);
    expect(getUserByEmail).not.toHaveBeenCalled();
  });
  it('n’est pas redemandée à l’utilisateur connecté pour sa propre adresse', async () => {
    verifyIdToken.mockResolvedValue({ email: 'A@b.co' });
    expect((await call('Bearer t')).status).toBe(200);
    expect(requireTurnstile).not.toHaveBeenCalled();
  });
  it('reste exigée pour l’adresse d’un autre', async () => {
    verifyIdToken.mockResolvedValue({ email: 'autre@b.co' });
    await call('Bearer t');
    expect(requireTurnstile).toHaveBeenCalled();
  });
});
