// Jeton court qui autorise une connexion audio : lié à un appel et à un côté (a ou b), signé par le serveur.
import crypto from 'node:crypto';
export type Leg = 'a' | 'b';
const sig = (s: string) => crypto.createHmac('sha256', 'translate:' + process.env.API_SECRET_ENC_KEY).update(s).digest('base64url');
export function signLeg(id: string, leg: Leg, ttlSec = 4 * 3600, now = Date.now()) { const body = `${id}.${leg}.${Math.floor(now / 1000) + ttlSec}`; return `${body}.${sig(body)}`; }
export function checkLeg(token: string, now = Date.now()): { id: string; leg: Leg } | null {
  const [id, leg, exp, s] = String(token).split('.');
  if (!s || (leg !== 'a' && leg !== 'b') || !(Number(exp) * 1000 > now)) return null;
  const good = sig(`${id}.${leg}.${exp}`);
  return good.length === s.length && crypto.timingSafeEqual(Buffer.from(good), Buffer.from(s)) ? { id, leg } : null;
}
