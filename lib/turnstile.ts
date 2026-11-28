import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { db } from './firebase-admin';
// Cloudflare Turnstile : configuration et vérification côté serveur d'un jeton (à usage unique, lié à une soumission).
export class TurnstileUnavailable extends Error {}
export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const turnstileConfigured = () => !!process.env.TURNSTILE_SECRET_KEY && !!turnstileSiteKey();
export async function verifyTurnstile(token: string, ip?: string | null): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY ?? '', response: token }); if (ip && ip !== 'unknown') form.set('remoteip', ip);
  try { const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000), cache: 'no-store' }); return !!(await r.json()).success; }
  catch { throw new TurnstileUnavailable(); }   // Cloudflare injoignable : on ne laisse pas passer, on demande de réessayer
}

/** Exige un jeton Turnstile valide quand Turnstile est configuré (sans effet sinon : le site reste utilisable). Lève 400 captcha_invalid ou 503 captcha_unavailable. */
export async function requireTurnstile(token: string | undefined, ip: string | null | undefined, HttpErr: new (status: number, code: string) => Error) {
  if (!turnstileConfigured()) return;
  let ok = false; try { ok = await verifyTurnstile(token ?? '', ip); } catch { throw new HttpErr(503, 'captcha_unavailable'); }
  if (!ok) throw new HttpErr(400, 'captcha_invalid');
}

// Billet de vérification à usage unique (10 min) : délivré après un jeton Turnstile valide, il permet de contrôler le robot AVANT de créer le compte Firebase, puis d'être présenté à la création du profil.
const mac = (m: string) => crypto.createHmac('sha256', process.env.TURNSTILE_SECRET_KEY ?? '').update('ticket.' + m).digest('base64url');
export function issueTicket(now = Date.now()) { const n = crypto.randomBytes(12).toString('base64url'), e = now + 600_000; return `${n}.${e}.${mac(n + '.' + e)}`; }
export async function consumeTicket(t: string | undefined, HttpErr: new (status: number, code: string) => Error, now = Date.now()) {
  const [n, e, m] = (t ?? '').split('.'); const exp = Number(e);
  const good = n && m && Number.isFinite(exp) && exp > now ? mac(n + '.' + e) : '';
  if (!good || good.length !== m.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(m))) throw new HttpErr(400, 'captcha_invalid');
  await db.doc(`idempotency_records/tk_${n}`).create({ expiresAt: exp, ttl: Timestamp.fromMillis(exp + 60_000) }).catch(() => { throw new HttpErr(400, 'captcha_invalid'); });   // usage unique
}
/** Création de profil : accepte un jeton Turnstile frais (connexion sociale) ou un billet délivré avant l'inscription par e-mail. */
export async function requireHuman(o: { token?: string; ticket?: string }, ip: string | null | undefined, HttpErr: new (status: number, code: string) => Error) {
  if (!turnstileConfigured()) return; if (o.ticket) return consumeTicket(o.ticket, HttpErr); return requireTurnstile(o.token, ip, HttpErr);
}
