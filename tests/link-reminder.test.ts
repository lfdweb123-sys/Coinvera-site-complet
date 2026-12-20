import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ store: new Map<string, any>(), paid: false, mails: [] as any[] }));
vi.mock('@/lib/firebase-admin', () => ({ db: {
  doc: (p: string) => ({ get: async () => ({ exists: h.store.has(p), data: () => h.store.get(p) }), update: async (d: any) => { h.store.set(p, { ...h.store.get(p), ...d }); } }),
  collection: () => ({ where: () => ({ where: () => ({ limit: () => ({ get: async () => ({ empty: !h.paid }) }) }) }) }) } }));
vi.mock('@/lib/brevo', () => ({ sendMail: async (to: string, s: string) => { h.mails.push({ to, s }); }, esc: (s: string) => s, NAME_MARK: '%%NAME%%', greetName: () => undefined }));
import { remindAbandonedLink } from '@/lib/link-reminder';
const old = { toMillis: () => Date.now() - 40 * 60_000 }, fresh = { toMillis: () => Date.now() - 5 * 60_000 };
const tx = (o: any = {}) => ({ orderRef: 'link:L1', mode: 'live', status: 'pending', createdAt: old, ...o });
beforeEach(() => { h.store.clear(); h.mails.length = 0; h.paid = false; process.env.BREVO_API_KEY = 'k'; process.env.SUPPORT_EMAIL = 's@x.fr'; h.store.set('payment_links/L1', { merchantId: 'm', title: 'Facture', amount: 10_000_000, active: true, customerEmail: 'c@x.fr', customerName: 'Cli' }); });
describe('rappel de paiement abandonné', () => {
  it('envoie un seul rappel au client après 30 min', async () => { expect(await remindAbandonedLink(tx())).toBe(true); expect(h.mails[0].to).toBe('c@x.fr'); expect(await remindAbandonedLink(tx())).toBe(false); expect(h.mails.length).toBe(1); });
  it('pas de rappel avant 30 min, sans e-mail client, si déjà payé ou hors lien', async () => {
    expect(await remindAbandonedLink(tx({ createdAt: fresh }))).toBe(false);
    expect(await remindAbandonedLink(tx({ orderRef: 'shop:1' }))).toBe(false);
    h.paid = true; expect(await remindAbandonedLink(tx())).toBe(false); h.paid = false;
    h.store.set('payment_links/L1', { ...h.store.get('payment_links/L1'), customerEmail: undefined }); expect(await remindAbandonedLink(tx())).toBe(false);
    expect(h.mails.length).toBe(0);
  });
});
