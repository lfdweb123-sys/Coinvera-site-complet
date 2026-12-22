import { db } from '../firebase-admin';
import { twofaRefs } from '../twofa';
// Double authentification de la caisse. Le secret est propre à la caisse (caisse_2fa) ; une personne qui a déjà activé la 2FA sur coinvera.me
// doit saisir le même code ici. La session validée est gardée à part (caisse_mfa) pour ne pas toucher à celle du site principal.
export type MfaState = { on: boolean; source: 'caisse' | 'coinvera' | null; secret: string | null; lastStep: number };
export async function mfaState(uid: string): Promise<MfaState> {
  const own = (await db.doc(`caisse_2fa/${uid}`).get()).data(); const lastStep = own?.lastStep ?? 0;
  if (own?.totpSecret) return { on: true, source: 'caisse', secret: own.totpSecret, lastStep };
  for (const role of ['merchant', 'admin']) { const R = twofaRefs({ uid, role });
    if ((await R.prof.get()).data()?.twoFactor) return { on: true, source: 'coinvera', secret: (await R.secret.get()).data()?.totpSecret ?? null, lastStep }; }
  return { on: false, source: null, secret: null, lastStep };
}
export const mfaPassed = async (uid: string, authTime: number) => (await db.doc(`caisse_mfa/${uid}`).get()).data()?.authTime === authTime;
