import { db } from '../firebase-admin';
import { warn } from '../log';
import { sendMail } from '../brevo';
import { simpleEmail, greetName } from '../mail';
import { CAISSE_URL } from './url';
import { pushUser } from '../push';
// Notifications de la caisse : push sur le téléphone (si l'application est installée et autorisée), sinon e-mail. Ne lève jamais d'erreur.
export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const vapidPublic = () => process.env.VAPID_PUBLIC_KEY ?? null;
/** Adresse d'un service de notification officiel (Google, Mozilla, Apple, Microsoft) : le serveur n'envoie jamais de requête ailleurs (protection SSRF). */
export const isPushEndpoint = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(x.hostname); } catch { return false; } };
const subDoc = (uid: string, endpoint: string) => db.doc(`caisse_push/${uid}_${Buffer.from(endpoint).toString('base64url').slice(-40)}`);
export async function saveSub(uid: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) { await subDoc(uid, sub.endpoint).set({ uid, sub, at: Date.now() }); }
export async function dropSub(uid: string, endpoint: string) { await subDoc(uid, endpoint).delete(); }
export async function notifyShop(uid: string, p: { title: string; body: string; url?: string; email?: string; name?: string }) {
  let sent = await pushUser(uid, 'caisse', { title: p.title, body: p.body, url: p.url });   // Firebase Cloud Messaging ; les anciens abonnements restent servis ci-dessous
  try {
    if (pushReady()) {
      const m: any = await import('web-push'); const webpush = m.default ?? m;
      webpush.setVapidDetails('mailto:' + (process.env.SUPPORT_EMAIL ?? 'support@coinvera.me'), process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
      const docs = (await db.collection('caisse_push').where('uid', '==', uid).limit(10).get()).docs;
      for (const d of docs) { if (!isPushEndpoint(String(d.data().sub?.endpoint))) continue; try { await webpush.sendNotification(d.data().sub, JSON.stringify({ title: p.title, body: p.body, url: p.url ?? '/app' }), { TTL: 3600 }); sent++; } catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await d.ref.delete().catch(() => {}); else warn('caisse.push_failed', { status: e?.statusCode }); } }
    }
  } catch (e) { warn('caisse.push_error', { message: (e as Error).message }); }
  if (!sent && p.email && process.env.BREVO_API_KEY && process.env.SUPPORT_EMAIL) {
    try { await sendMail(p.email, p.title, simpleEmail({ caisse: true, title: p.title, name: greetName(p.name, p.email), paragraphs: [p.body], link: { href: CAISSE_URL + (p.url ?? '/app'), label: 'Ouvrir ma caisse' }, note: 'Installez la caisse sur votre téléphone pour recevoir ces alertes en notification.' })); } catch (e) { warn('caisse.notify_mail_failed', { message: (e as Error).message }); }
  }
}
