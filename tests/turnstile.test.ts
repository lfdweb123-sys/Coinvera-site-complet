import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TurnstileUnavailable, turnstileConfigured, verifyTurnstile } from '@/lib/turnstile';
const env = { ...process.env };
beforeEach(() => { process.env.TURNSTILE_SECRET_KEY = 'secret'; process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site'; });
afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });
describe('Cloudflare Turnstile', () => {
  it('n\'est actif que si la clé du site ET la clé secrète sont présentes', () => {
    expect(turnstileConfigured()).toBe(true); delete process.env.TURNSTILE_SECRET_KEY; expect(turnstileConfigured()).toBe(false);
    process.env.TURNSTILE_SECRET_KEY = 'secret'; delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY; expect(turnstileConfigured()).toBe(false);
  });
  it('envoie le secret, le jeton et l\'adresse IP à Cloudflare, et accepte un jeton valide', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ success: true }) })); vi.stubGlobal('fetch', f);
    expect(await verifyTurnstile('tok123', '203.0.113.9')).toBe(true);
    const [url, init] = f.mock.calls[0] as any; expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const b = new URLSearchParams(String(init.body)); expect(b.get('secret')).toBe('secret'); expect(b.get('response')).toBe('tok123'); expect(b.get('remoteip')).toBe('203.0.113.9');
  });
  it('refuse un jeton rejeté par Cloudflare, vide ou démesuré, sans appeler Cloudflare quand il est inutilisable', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) })); vi.stubGlobal('fetch', f);
    expect(await verifyTurnstile('mauvais')).toBe(false); expect(f).toHaveBeenCalledTimes(1);
    expect(await verifyTurnstile('')).toBe(false); expect(await verifyTurnstile('x'.repeat(3000))).toBe(false); expect(f).toHaveBeenCalledTimes(1);
  });
  it('si Cloudflare est injoignable : erreur « indisponible » (on ne laisse pas passer)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau'); }));
    await expect(verifyTurnstile('tok')).rejects.toBeInstanceOf(TurnstileUnavailable);
  });
  it('n\'envoie pas d\'adresse IP « unknown »', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ success: true }) })); vi.stubGlobal('fetch', f); await verifyTurnstile('t', 'unknown');
    expect(new URLSearchParams(String((f.mock.calls[0] as any)[1].body)).has('remoteip')).toBe(false);
  });
});
