import { z } from 'zod';
import { sendMail } from '../brevo';
import { simpleEmail } from '../mail';
import { ALERT_TO } from '../cards/refill';
import { HttpError } from '../auth';
import { warn } from '../log';
// Message préparé par Coinvera AI puis CONFIRMÉ par l'utilisateur (bouton) : envoyé par e-mail au support ou à l'administrateur. Rien n'est enregistré ; l'adresse de l'utilisateur sert de « répondre à ».
export const CONTACT = z.object({ to: z.enum(['support', 'admin']), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(5).max(2000) });
export const CONTACT_TAG = /\[\[CONTACT\s*(\{[\s\S]*?\})\s*\]\]/;
const one = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
export function recipientsFor(to: 'support' | 'admin'): string[] {
  const support = (process.env.SUPPORT_EMAIL ?? '').trim(); const all = ALERT_TO();
  return to === 'support' ? (support ? [support] : all.slice(0, 1)) : all;
}
export async function contactTeam(u: { uid: string; email: string; fullName?: string; company?: string }, i: z.infer<typeof CONTACT>, send: typeof sendMail = sendMail) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) throw new HttpError(400, 'invalid_email');
  const list = recipientsFor(i.to); if (!list.length) throw new HttpError(503, 'contact_unavailable');
  const who = i.to === 'support' ? 'au support' : 'à l’administrateur', subject = `[Coinvera AI] ${one(i.subject)}`;
  const html = simpleEmail({ title: one(i.subject), paragraphs: i.message.split(/\n{2,}/).map(x => x.trim()).filter(Boolean), rows: [['Utilisateur', one(u.fullName ?? '') || '—'], ['E-mail', u.email], ['Entreprise', one(u.company ?? '') || '—'], ['Identifiant', u.uid], ['Destinataire', i.to === 'support' ? 'Support' : 'Administrateur']], note: 'Message rédigé avec Coinvera AI et confirmé par l’utilisateur avant l’envoi. Répondez directement à cet e-mail : la réponse ira à l’utilisateur.' });
  let ok = 0; for (const to of list) { try { await send(to, subject, html, undefined, { email: u.email, name: one(u.fullName ?? '') || undefined }); ok++; } catch (e) { warn('ai.contact_failed', { message: (e as Error).message }); } }
  if (!ok) throw new HttpError(502, 'contact_failed');
  await send(u.email, 'Votre message a bien été transmis', simpleEmail({ title: `Message transmis ${who}`, name: undefined, paragraphs: ['Voici une copie de ce que nous avons reçu. Nous vous répondons par e-mail dès que possible.', i.message], note: 'Vous recevez cette copie car vous avez demandé à Coinvera AI de contacter notre équipe.' })).catch(() => {});
  return { sent: ok };
}
