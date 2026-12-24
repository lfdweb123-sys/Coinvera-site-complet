import crypto from 'node:crypto';
import { adminAuth, db } from './firebase-admin';
import { HttpError } from './auth';
import { createMerchantProfile } from './merchant-profile';
import { sendMail, greetName } from './brevo';
import { simpleEmail } from './mail';
import { getSettings } from './settings';
import { sendWhatsAppTemplate, WhatsAppError } from './whatsapp';
import { SITE } from './site';
import { warn } from './log';

// Compte créé par l'administrateur pour un client. Le mot de passe provisoire part au client (e-mail, WhatsApp) et n'est jamais enregistré ni journalisé.
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';   // sans caractères ambigus (0/O, 1/l/I)
export const tempPassword = () => Array.from({ length: 12 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');

export type NewUser = { email: string; fullName: string; company: string; phone: string };
export async function createUserByAdmin(u: NewUser) {
  const email = u.email.trim().toLowerCase(), password = tempPassword(), login = `${SITE}/login`;
  let uid: string;
  try { uid = (await adminAuth.createUser({ email, password, displayName: u.fullName, emailVerified: true })).uid; }
  catch (e: any) { if (e?.code === 'auth/email-already-exists') throw new HttpError(409, 'email_exists'); throw e; }
  try { await createMerchantProfile(uid, email, u.fullName, u.company, { emailVerified: true }); if (u.phone) await db.doc(`merchants/${uid}`).update({ phone: u.phone }); }
  catch (e) { await adminAuth.deleteUser(uid).catch(() => {}); throw e; }   // jamais un accès sans profil

  let mailed = false, whatsapp: { sent: boolean; error?: string } | null = null;
  try {
    await sendMail(email, 'Vos accès Coinvera', simpleEmail({ title: 'Votre compte Coinvera est prêt', name: greetName(u.fullName, email),
      paragraphs: ['Un compte a été créé pour vous. Connectez-vous avec les accès ci-dessous, puis changez le mot de passe dans Paramètres.'],
      rows: [['E-mail', email], ['Mot de passe provisoire', password]], link: { href: login, label: 'Me connecter' }, note: 'Ne transmettez ces accès à personne.' }));
    mailed = true;
  } catch (e) { warn('admin.user_mail_failed', { uid, message: (e as Error).message }); }
  if (u.phone) {
    const s = await getSettings();
    try { await sendWhatsAppTemplate(u.phone, s.whatsappAccountTemplate, s.whatsappLang, [u.fullName, email, password, login]); whatsapp = { sent: true }; }
    catch (e) { whatsapp = { sent: false, error: e instanceof WhatsAppError ? [e.meta && `Meta ${e.meta}`, e.message].filter(Boolean).join(' : ') : (e as Error).message }; }
  }
  return { uid, email, password, login, mailed, whatsapp };
}
