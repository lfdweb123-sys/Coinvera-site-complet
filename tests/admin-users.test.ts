import { describe, expect, it, vi } from 'vitest';
const mails: string[] = [], wa: string[][] = [];
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: () => ({ update: async () => {}, get: async () => ({ data: () => undefined }) }) }, adminAuth: { createUser: async (u: any) => { if (u.email === 'deja@x.co') throw { code: 'auth/email-already-exists' }; return { uid: 'n1' }; }, deleteUser: async () => {} } }));
vi.mock('@/lib/merchant-profile', () => ({ createMerchantProfile: async () => true }));
vi.mock('@/lib/brevo', async o => ({ ...(await o<typeof import('@/lib/brevo')>()), sendMail: async (_t: string, _s: string, html: string) => { mails.push(html); } }));
vi.mock('@/lib/whatsapp', async o => ({ ...(await o<typeof import('@/lib/whatsapp')>()), sendWhatsAppTemplate: async (_to: string, _t: string, _l: string, p: string[]) => { wa.push(p); return { id: '1' }; } }));
import { createUserByAdmin, tempPassword } from '@/lib/admin-users';

describe('compte créé par l’administrateur', () => {
  it('envoie les accès par e-mail et WhatsApp', async () => {
    const r = await createUserByAdmin({ email: 'Awa@X.co', fullName: 'Awa', company: '', phone: '22901660000' });
    expect(r.email).toBe('awa@x.co'); expect(r.mailed).toBe(true); expect(r.whatsapp).toEqual({ sent: true });
    expect(mails[0]).toContain(r.password); expect(wa[0]).toContain(r.password);
  });
  it('refuse une adresse déjà utilisée', async () => { await expect(createUserByAdmin({ email: 'deja@x.co', fullName: 'B', company: '', phone: '' })).rejects.toMatchObject({ code: 'email_exists' }); });
  it('mot de passe de 12 caractères sans ambiguïté', () => { expect(tempPassword()).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{12}$/); });
});
