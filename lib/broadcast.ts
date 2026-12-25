import { pushUser } from './push';
import { z } from 'zod';
import { db } from './firebase-admin';
import { HttpError } from './auth';
import { announcementEmail } from './mail';
import { esc, greetName, NAME_MARK, sendMail } from './brevo';
import { SITE } from './site';
// Envoi d'e-mails par l'administration. RIEN n'est conservé : ni le sujet, ni le texte, ni la liste des destinataires (aucune écriture en base).
export const MAIL = z.object({
  mode: z.enum(['all', 'some', 'custom']), emails: z.array(z.string().trim().toLowerCase().email().max(254)).max(200).optional(), ids: z.array(z.string().min(1).max(128)).max(2000).optional(), onlyActive: z.boolean().optional(),
  subject: z.string().trim().min(2).max(150), title: z.string().trim().min(2).max(150), message: z.string().trim().min(2).max(10_000),
  buttonLabel: z.string().trim().max(40).optional(), buttonUrl: z.string().trim().max(500).optional(), preview: z.boolean().optional(),
});
export type MailInput = z.infer<typeof MAIL>;
export const MAX_RECIPIENTS = 2000;
export const htmlOf = (i: MailInput) => {
  if (i.buttonUrl && !/^https:\/\/[^\s"'<>]+$/i.test(i.buttonUrl)) throw new HttpError(400, 'invalid_button_url');
  if ((i.buttonUrl ?? '') !== '' && !(i.buttonLabel ?? '')) throw new HttpError(400, 'invalid_button_label');
  return announcementEmail({ title: i.title, message: i.message, button: i.buttonUrl ? { label: i.buttonLabel ?? '', href: i.buttonUrl } : undefined });
};
type R = { email: string; name: string; uid?: string };
const nameOf = (m: Record<string, any>) => String([m.fullName, m.name, m.displayName, m.businessName].find(x => typeof x === 'string' && x.trim()) ?? '').trim().slice(0, 80) || 'cher client';
// Destinataires : comptes marchands (jamais les administrateurs), adresse valide, sans doublon.
export async function recipients(i: MailInput): Promise<R[]> {
  // Adresses saisies à la main (clients, partenaires…) : pas besoin d'avoir un compte.
  if (i.mode === 'custom') return [...new Set(i.emails ?? [])].map(email => ({ email, name: greetName('', email) ?? 'cher client' }));
  const admins = new Set((await db.collection('admins').get()).docs.map(d => d.id));
  let docs = (await db.collection('merchants').get()).docs.filter(d => !admins.has(d.id));
  if (i.mode === 'some') { const w = new Set(i.ids ?? []); docs = docs.filter(d => w.has(d.id)); }
  if (i.onlyActive) docs = docs.filter(d => d.data().status === 'active');
  const seen = new Set<string>(), out: R[] = [];
  for (const d of docs) { const m = d.data(), e = String(m.email ?? '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || seen.has(e)) continue; seen.add(e); out.push({ email: e, name: nameOf(m), uid: d.id }); }
  if (out.length > MAX_RECIPIENTS) throw new HttpError(400, 'too_many_recipients');
  return out;
}
// Envoi par petits groupes ; on renvoie seulement des compteurs (et les adresses en échec, affichées à l'écran puis oubliées).
export async function deliver(list: R[], subject: string, html: string, send: typeof sendMail = sendMail) {
  let sent = 0; const failed: string[] = [];
  for (let k = 0; k < list.length; k += 5) await Promise.all(list.slice(k, k + 5).map(async r => { try { await send(r.email, subject, html.split(NAME_MARK).join(esc(r.name))); sent++; } catch { failed.push(r.email); } }));
  return { sent, failed };
}
/** La même annonce en notification sur les appareils des destinataires qui ont un compte. Rien n'est conservé. */
export async function pushAnnouncement(list: R[], title: string, message: string, buttonUrl?: string) {
  let url: string | undefined;
  if (buttonUrl) { try { const target = new URL(buttonUrl); if (target.origin === new URL(SITE).origin) url = `${target.pathname}${target.search}${target.hash}`; } catch {} }
  for (let k = 0; k < list.length; k += 20) await Promise.all(list.slice(k, k + 20).map(r => (r.uid ? pushUser(r.uid, 'main', { title, body: message.slice(0, 200), ...(url ? { url } : {}) }) : 0)));
}
