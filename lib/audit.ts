import { adminAuth, db } from './firebase-admin';
import { info, warn } from './log';
import { sendMail } from './brevo';
import { pushUser } from './push';
import { notificationEmail, greetName } from './mail';
export const audit = async (adminUid: string, action: string, details: object = {}) => {
  let adminEmail = ''; try { adminEmail = (await adminAuth.getUser(adminUid)).email ?? ''; } catch {}
  info('admin.' + action, { adminUid, adminEmail, ...details });
  // Firestore refuse les valeurs `undefined` : on les retire (un champ facultatif absent ne doit jamais faire échouer l'action d'un admin).
  const clean = JSON.parse(JSON.stringify(details ?? {}));
  return db.collection('audit_logs').add({ adminUid, adminEmail, action, details: clean, createdAt: new Date() });
};
// Chaque notification est enregistrée dans le tableau de bord ET envoyée par e-mail à l'utilisateur. L'échec de l'e-mail ne bloque jamais l'opération.
export async function merchantEmail(merchantId: string) {
  const m = (await db.doc(`merchants/${merchantId}`).get()).data(); let to = typeof m?.email === 'string' ? m.email : '';
  if (!to) { try { to = (await adminAuth.getUser(merchantId)).email ?? ''; } catch { /* compte introuvable */ } }
  return to;
}
/** Libellé d'un utilisateur pour les e-mails destinés à l'administrateur : « Nom · e-mail » (à défaut, l'e-mail ou l'identifiant). */
export async function merchantLabel(merchantId: string) {
  const m = (await db.doc(`merchants/${merchantId}`).get().catch(() => null))?.data(); const to = await merchantEmail(merchantId).catch(() => '');
  const n = [m?.fullName, m?.name, m?.displayName, m?.businessName].find(x => typeof x === 'string' && x.trim());
  return [typeof n === 'string' ? n.trim() : '', to].filter(Boolean).join(' · ') || merchantId;
}
async function emailTo(merchantId: string, title: string, body: string) {
  const to = await merchantEmail(merchantId);
  if (!to || !process.env.BREVO_API_KEY || !process.env.SUPPORT_EMAIL) return;
  const m = (await db.doc(`merchants/${merchantId}`).get()).data(); const nm = [m?.fullName, m?.name, m?.displayName, m?.businessName].find(x => typeof x === 'string' && x.trim());
  const e = notificationEmail({ title, body, name: greetName(nm, to) }); await sendMail(to, e.subject, e.html);
}
export const notify = async (merchantId: string, title: string, body = '', url?: string) => {
  const ref = await db.collection('notifications').add({ merchantId, title, body, read: false, createdAt: new Date() });
  await pushUser(merchantId, 'main', { title, body, url });
  await emailTo(merchantId, title, body).catch(e => warn('notify.email_failed', { merchantId, message: (e as Error).message }));
  return ref;
};
/** Cloche + push, sans e-mail (l'événement a déjà son e-mail, ou n'en demande pas). `secret` : texte sans code pour un appareil déconnecté. */
export const notifyQuiet = async (merchantId: string, title: string, body = '', safe?: { title: string; body?: string }, url?: string) => {
  try { await db.collection('notifications').add({ merchantId, title, body, read: false, createdAt: new Date() }); await pushUser(merchantId, 'main', { title, body, safe, url }); }
  catch (e) { warn('notify.quiet_failed', { merchantId, message: (e as Error).message }); }
};
