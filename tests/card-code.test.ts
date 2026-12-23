import { describe, expect, it, vi } from 'vitest';
const added: any[] = [], mails: any[] = [];
vi.mock('@/lib/firebase-admin', () => ({ db: { collection: () => ({ add: async (v: any) => { added.push(v); } }), doc: (p: string) => ({ get: async () => ({ data: () => (p.startsWith('merchants/') ? { email: 'a@b.co', fullName: 'Awa' } : undefined) }), set: async () => {} }) }, adminAuth: {} }));
vi.mock('@/lib/brevo', async o => ({ ...(await o<typeof import('@/lib/brevo')>()), sendMail: async (to: string, subject: string, html: string) => { mails.push({ to, subject, html }); } }));
vi.stubEnv('BREVO_API_KEY', 'x'); vi.stubEnv('SUPPORT_EMAIL', 's@c.me'); vi.stubEnv('API_SECRET_ENC_KEY', 'a'.repeat(64));
import { revealNotification, sendCardCode } from '@/lib/card-code';

describe('code de vérification des cartes', () => {
  it('part par e-mail et en notification, jamais en clair en base', async () => {
    await sendCardCode('u1', { cardId: 'c1', code: '493817', last4: '4242', merchant: 'Shop', amount: '12.00', currency: 'USD', expiresAt: Date.now() + 300_000 });
    expect(mails[0].to).toBe('a@b.co'); expect(mails[0].html).toContain('493817');
    expect(JSON.stringify(added[0])).not.toContain('493817');
    const n = revealNotification(added[0]); expect(n.code).toBe('493817'); expect(n.codeEnc).toBeUndefined();
  });
  it('n’est plus donné après échéance', () => {
    const n = revealNotification(added[0], Date.now() + 600_000); expect(n.code).toBeUndefined(); expect(n.body).toContain('code expiré');
  });
});
