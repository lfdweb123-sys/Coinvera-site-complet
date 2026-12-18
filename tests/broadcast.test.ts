import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/firebase-admin', () => ({ db: {} }));
import { announcementEmail } from '@/lib/mail';
import { deliver, htmlOf, MAIL } from '@/lib/broadcast';
const base = { mode: 'all' as const, subject: 'Nouveauté', title: 'Bonne nouvelle', message: 'Ligne 1\n\n<script>alert(1)</script>' };
describe('e-mails de l’administration', () => {
  it('gabarit pro : texte échappé, coordonnées du site en pied de page', () => {
    const h = announcementEmail({ title: 'T <b>', message: base.message, button: { label: 'Voir', href: 'https://www.coinvera.me/x' } });
    expect(h).not.toContain('<script>'); expect(h).toContain('&lt;script&gt;'); expect(h).toContain('%%NAME%%');
    for (const s of ['www.coinvera.me', 'Coinvera LLC', 'mailto:', '/contact', 'helpcenter.coinvera.me', 'status.coinvera.me', '/terms', '/privacy', 'Facebook']) expect(h).toContain(s);
  });
  it('lien du bouton : https obligatoire, texte obligatoire', () => {
    expect(() => htmlOf(MAIL.parse({ ...base, buttonLabel: 'Go', buttonUrl: 'javascript:alert(1)' }))).toThrow(); expect(() => htmlOf(MAIL.parse({ ...base, buttonUrl: 'https://a.fr' }))).toThrow(); expect(htmlOf(MAIL.parse({ ...base, buttonLabel: 'Go', buttonUrl: 'https://a.fr/x' }))).toContain('https://a.fr/x');
  });
  it('envoi : nom de chaque destinataire, échecs comptés, rien n’est stocké', async () => {
    const out: string[] = []; const r = await deliver([{ email: 'a@x.fr', name: 'Awa' }, { email: 'b@x.fr', name: 'Bob <i>' }, { email: 'c@x.fr', name: 'Cy' }], 'S', 'Bonjour %%NAME%%', async (to, _s, h) => { if (to === 'b@x.fr') throw new Error('x'); out.push(h); });
    expect(r).toEqual({ sent: 2, failed: ['b@x.fr'] }); expect(out).toEqual(['Bonjour Awa', 'Bonjour Cy']);
  });
});
