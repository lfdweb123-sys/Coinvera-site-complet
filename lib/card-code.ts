import { FieldValue } from 'firebase-admin/firestore';
import { db } from './firebase-admin';
import { enc, dec } from './apikey';
import { sendMail, greetName } from './brevo';
import { simpleEmail } from './mail';
import { merchantEmail } from './audit';
import { SITE } from './site';
import { pushUser } from './push';
import { warn } from './log';

// Code de vérification d'une carte (3-D Secure, Apple Pay / Google Pay) : envoyé au titulaire par e-mail ET en notification sur le site.
// En base il n'est gardé que chiffré, et retiré après son échéance. Il n'est jamais journalisé.
export type CardCode = { cardId: string; code: string; last4?: string | null; merchant?: string | null; amount?: string | null; currency?: string | null; expiresAt: number; purpose?: string };

export async function sendCardCode(uid: string, c: CardCode) {
  const amount = c.amount ? `${c.amount} ${c.currency ?? ''}`.trim() : '';
  const card = c.last4 ? `Carte •••• ${c.last4}` : 'Votre carte';
  await db.collection('notifications').add({ merchantId: uid, title: 'Code de vérification de votre carte', body: [card, c.merchant, amount].filter(Boolean).join(' · '), codeEnc: enc(c.code), expiresAt: c.expiresAt, read: false, createdAt: new Date() });
  await db.doc(`card_code_alerts/${uid}`).set({ at: Date.now() });   // signal lu par le tableau de bord ouvert (une seule lecture)
  await pushUser(uid, 'main', { title: `${c.code} : code de votre carte`, body: [card, c.merchant, amount].filter(Boolean).join(' · '), url: '/dashboard/mes-cartes', ttl: Math.max(30, Math.round((c.expiresAt - Date.now()) / 1000)), tag: `code-${c.cardId}`, safe: { title: 'Code de vérification de votre carte', body: 'Connectez-vous ou consultez votre e-mail.' } });
  try {
    const to = await merchantEmail(uid); if (!to || !process.env.BREVO_API_KEY || !process.env.SUPPORT_EMAIL) return;
    const m = (await db.doc(`merchants/${uid}`).get()).data();
    const rows: [string, string][] = [['Carte', c.last4 ? `•••• ${c.last4}` : 'Carte virtuelle'], ...(c.merchant ? [['Commerçant', c.merchant] as [string, string]] : []), ...(amount ? [['Montant', amount] as [string, string]] : [])];
    const min = Math.max(1, Math.round((c.expiresAt - Date.now()) / 60_000));
    await sendMail(to, `${c.code} est le code de vérification de votre carte`, simpleEmail({ title: 'Code de vérification de votre carte', name: greetName(m?.fullName, to), code: c.code, rows,
      paragraphs: [`Saisissez ce code sur la page du marchand. Il expire dans environ ${min} minute${min > 1 ? 's' : ''}.`, 'Si vous n’êtes pas à l’origine de cette opération, gelez la carte sans attendre.'],
      link: { href: `${SITE}/dashboard`, label: 'Ouvrir mon tableau de bord' } }));
  } catch (e) { warn('card_code.email_failed', { merchantId: uid, message: (e as Error).message }); }
}

/** Notification telle qu'envoyée au navigateur : le code est déchiffré tant qu'il est valable, jamais la forme chiffrée. */
export function revealNotification(n: Record<string, any>, now = Date.now()) {
  const { codeEnc, expiresAt, ...rest } = n;
  if (!codeEnc) return n;
  if (!(expiresAt > now)) return { ...rest, body: `${rest.body} · code expiré` };
  try { return { ...rest, code: dec(codeEnc) }; } catch { return rest; }
}
export const lastCodeAt = async (uid: string) => Number((await db.doc(`card_code_alerts/${uid}`).get()).data()?.at ?? 0);

/** Retire les codes expirés des notifications (la notification reste) et les codes gardés pour l'affichage sur la carte. */
export async function purgeCardCodes() {
  const n = await db.collection('notifications').where('expiresAt', '<', Date.now()).limit(200).get();
  const k = await db.collection('card_codes').where('expiresAt', '<', Date.now()).limit(200).get();
  const b = db.batch(); n.docs.forEach(d => b.update(d.ref, { codeEnc: FieldValue.delete(), expiresAt: FieldValue.delete(), body: `${d.data().body} · code expiré` })); k.docs.forEach(d => b.delete(d.ref)); await b.commit();
  return n.size + k.size;
}
