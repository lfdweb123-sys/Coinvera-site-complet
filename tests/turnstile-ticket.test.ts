import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
const h = vi.hoisted(() => { const used = new Set<string>(); return { used, db: { doc: (p: string) => ({ create: async () => { if (used.has(p)) throw new Error('exists'); used.add(p); } }) } }; });
vi.mock('../lib/firebase-admin', () => ({ db: h.db }));
import { issueTicket, consumeTicket, requireHuman } from '../lib/turnstile';
class E extends Error { constructor(public status: number, public code: string) { super(code); } }
beforeEach(() => { h.used.clear(); process.env.TURNSTILE_SECRET_KEY = 'sk'; process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'pk'; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.TURNSTILE_SECRET_KEY; delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY; });
describe('billet anti-robot', () => {
  it('est à usage unique', async () => { const t = issueTicket(); await consumeTicket(t, E); await expect(consumeTicket(t, E)).rejects.toMatchObject({ code: 'captcha_invalid' }); });
  it('refuse falsifié, vide et expiré', async () => {
    const t = issueTicket(); const [n, e, m] = t.split('.');
    await expect(consumeTicket(`${n}.${Number(e) + 1}.${m}`, E)).rejects.toMatchObject({ code: 'captcha_invalid' });
    await expect(consumeTicket(undefined, E)).rejects.toMatchObject({ code: 'captcha_invalid' });
    await expect(consumeTicket(t, E, Date.now() + 700_000)).rejects.toMatchObject({ code: 'captcha_invalid' });
  });
  it('requireHuman : sans Turnstile configuré, laisse passer', async () => { delete process.env.TURNSTILE_SECRET_KEY; await expect(requireHuman({}, null, E)).resolves.toBeUndefined(); });
  it('requireHuman : configuré, refuse sans jeton ni billet, accepte un jeton validé par Cloudflare', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ success: true }) })));
    await expect(requireHuman({}, null, E)).rejects.toMatchObject({ code: 'captcha_invalid' });
    await expect(requireHuman({ token: 'abc' }, null, E)).resolves.toBeUndefined();
    await expect(requireHuman({ ticket: issueTicket() }, null, E)).resolves.toBeUndefined();
  });
});
