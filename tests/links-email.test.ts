import { beforeEach, describe, expect, it, vi } from 'vitest';
// Création d'un lien de paiement : l'e-mail du client (facultatif) reçoit automatiquement le lien ; un échec d'envoi n'annule jamais le lien.
const { store, mails, state } = vi.hoisted(() => ({ store: {} as Record<string, any>, mails: [] as any[], state: { fail: false } }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ get: async () => ({ exists: !!store[p], data: () => store[p] }), set: async (d: any) => { store[p] = d; }, update: async (d: any) => { store[p] = { ...store[p], ...d }; } }) } }));
vi.mock('@/lib/auth', () => ({ requireUser: async () => ({ uid: 'm1', role: 'merchant' }), fail: (e: any) => Response.json({ error: String(e?.message) }, { status: 500 }) }));
vi.mock('@/lib/ratelimit', () => ({ rateLimit: async () => {} }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/serialize', () => ({ byMerchant: async () => ({ items: [] }) }));
vi.mock('@/lib/brevo', () => ({ esc: (s: string) => s, NAME_MARK: '%%NAME%%', greetName: (n: any, e: any) => (typeof n === 'string' && n.trim()) || String(e ?? '').split('@')[0] || undefined, sendMail: async (to: string, subject: string, html: string) => { if (state.fail) throw new Error('brevo_500'); mails.push({ to, subject, html }); } }));
import { POST } from '@/app/api/links/route';
const post = (b: any) => POST(new Request('http://x/api/links', { method: 'POST', body: JSON.stringify(b) }));
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; mails.length = 0; state.fail = false; process.env.BREVO_API_KEY = 'k'; process.env.SUPPORT_EMAIL = 's@x.io'; store['merchants/m1'] = { businessName: 'Boutique Awa' }; });
describe('lien de paiement avec e-mail du client', () => {
  it('envoie le lien au client', async () => {
    const r = await post({ title: 'Robe', amount: 25, customerEmail: 'client@ex.com' }); const j = await r.json();
    expect(r.status).toBe(201); expect(j.emailed).toBe(true); expect(mails[0].to).toBe('client@ex.com'); expect(mails[0].html).toContain(j.url); expect(mails[0].html).toContain('Boutique Awa');
  });
  it('sans e-mail : aucun envoi', async () => { const j = await (await post({ title: 'Robe', amount: 25 })).json(); expect(j.emailed).toBeUndefined(); expect(mails.length).toBe(0); });
  it('e-mail invalide : refus', async () => { expect((await post({ title: 'Robe', amount: 25, customerEmail: 'pas-un-mail' })).status).toBe(400); });
  it('échec d’envoi : le lien est créé quand même et l’échec est signalé', async () => { state.fail = true; const r = await post({ title: 'Robe', amount: 25, customerEmail: 'client@ex.com' }); const j = await r.json(); expect(r.status).toBe(201); expect(j.emailed).toBe(false); expect(store['payment_links/' + j.id]).toBeDefined(); });
});
