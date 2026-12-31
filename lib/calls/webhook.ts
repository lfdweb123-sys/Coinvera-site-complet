// Signature des notifications téléphoniques : base64(HMAC-SHA1(jeton, adresse exacte + paramètres triés)).
import crypto from 'node:crypto';
import { commsConfig, secretOf } from '../comms/config';
import { SITE } from '../site';
export async function signedParams(req: Request) {
  const token = secretOf((await commsConfig()).twilioTokenEnc); if (!token) return null;
  const params = new URLSearchParams(await req.text()), u = new URL(req.url);
  const data = SITE + u.pathname + u.search + [...params.keys()].sort().map(k => k + params.get(k)).join('');
  const a = Buffer.from(crypto.createHmac('sha1', token).update(data).digest('base64')), b = Buffer.from(req.headers.get('x-twilio-signature') ?? '');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { params, q: u.searchParams } : null;
}
