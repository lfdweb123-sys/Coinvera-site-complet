import { randomBytes } from 'node:crypto';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { SITE } from '@/lib/site';
// Connexion par empreinte / visage (passkey WebAuthn) : la clé privée reste dans le téléphone, le serveur ne garde que la clé publique.
// Le gabarit RP (domaine) est celui du site ; PASSKEY_RP_ID permet de le forcer (ex. coinvera.me pour couvrir www.coinvera.me et le domaine nu).
export const RP_NAME = 'Coinvera';
export const rpID = () => process.env.PASSKEY_RP_ID || new URL(SITE).hostname.replace(/^www\./, '');
export const origins = () => {
  const id = rpID(), o = new Set([new URL(SITE).origin, `https://${id}`, `https://www.${id}`]);
  if (process.env.NODE_ENV !== 'production') { o.add('http://localhost:3000'); o.add('http://localhost:3111'); }
  return [...o];
};
export const MAX_PASSKEYS = 5, CHALLENGE_TTL = 5 * 60_000, RECENT_LOGIN_SEC = 600;
export const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
export const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));
type Kind = 'register' | 'login' | 'confirm';
/** Défi à usage unique, lié à un type d'opération (et à l'utilisateur à l'enregistrement), valable 5 minutes. */
export async function putChallenge(challenge: string, kind: Kind, uid?: string) {
  const id = randomBytes(18).toString('base64url');
  await db.doc(`passkey_challenges/${id}`).set({ challenge, kind, uid: uid ?? null, exp: Date.now() + CHALLENGE_TTL });
  return id;
}
export async function takeChallenge(id: string, kind: Kind, uid?: string): Promise<string> {
  const ref = db.doc(`passkey_challenges/${id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)}`);
  return db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data(); tx.delete(ref);   // supprimé quoi qu'il arrive : un défi ne sert qu'une fois
    if (!d || d.kind !== kind || d.exp < Date.now() || (kind !== 'login' && d.uid !== uid)) throw new HttpError(400, 'passkey_challenge_invalid');
    return d.challenge as string;
  });
}
export const cleanName = (n: unknown) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || 'Mon appareil';

export const CONFIRM_TTL = 5 * 60_000;
/** Confirmation par empreinte des actions sensibles (option du compte) : exigée seulement si l'utilisateur l'a activée ET possède au moins un appareil enregistré (jamais de blocage sans issue). */
export async function requirePasskeyConfirm(u: { uid: string; merchant: Record<string, any> }) {
  if (!u.merchant.passkeyConfirm) return;
  if ((await db.collection('passkeys').where('uid', '==', u.uid).limit(1).get()).empty) return;
  const at = (await db.doc(`passkey_confirm/${u.uid}`).get()).data()?.at;
  if (typeof at !== 'number' || Date.now() - at > CONFIRM_TTL) throw new HttpError(403, 'passkey_confirm_required');
}
export const recentlyConfirmed = async (uid: string) => { const at = (await db.doc(`passkey_confirm/${uid}`).get()).data()?.at; return typeof at === 'number' && Date.now() - at <= CONFIRM_TTL; };
