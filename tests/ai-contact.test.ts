import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/firebase-admin', () => ({ db: {}, adminAuth: {} }));
import { CONTACT, contactTeam, recipientsFor } from '@/lib/ai/contact';
const u = { uid: 'u1', email: 'a@x.fr', fullName: 'Awa <b>', company: 'X' };
describe('Coinvera AI → support / administrateur', () => {
  it('validation du message', () => { expect(() => CONTACT.parse({ to: 'x', subject: 'abc', message: 'bonjour' })).toThrow(); expect(() => CONTACT.parse({ to: 'support', subject: 'ab', message: 'bonjour' })).toThrow(); expect(CONTACT.parse({ to: 'admin', subject: 'Retrait bloqué', message: 'Bonjour, ...' }).to).toBe('admin'); });
  it('envoi : répondre-à = utilisateur, texte échappé, copie à l’utilisateur', async () => {
    process.env.SUPPORT_EMAIL = 'support@coinvera.me'; const sent: any[] = [];
    await contactTeam(u, { to: 'support', subject: 'Retrait <i>', message: 'Mon retrait <script>x</script>' }, async (to, subj, html, _a, rt) => { sent.push({ to, subj, html, rt }); });
    expect(sent[0]).toMatchObject({ to: 'support@coinvera.me', rt: { email: 'a@x.fr' } }); expect(sent[0].html).not.toContain('<script>'); expect(sent[0].html).toContain('&lt;script&gt;'); expect(sent.at(-1).to).toBe('a@x.fr');
  });
  it('« admin » écrit à tous les destinataires d’alerte ; échec total = erreur', async () => {
    process.env.SUPPORT_EMAIL = 'support@coinvera.me'; process.env.REFILL_ALERT_EMAILS = 'boss@x.fr'; expect(recipientsFor('admin').sort()).toEqual(['boss@x.fr', 'support@coinvera.me']);
    await expect(contactTeam(u, { to: 'admin', subject: 'Sujet', message: 'Message ok' }, async () => { throw new Error('x'); })).rejects.toMatchObject({ code: 'contact_failed' });
  });
});
