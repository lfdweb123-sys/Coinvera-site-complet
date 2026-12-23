import { db } from './firebase-admin';

// Une « session » = une connexion donnée : Firebase garde le même `auth_time` dans tous les jetons issus de cette connexion, même après renouvellement.
// Le tableau de bord et La caisse ont chacun leur connexion : fermer l'une ne ferme pas l'autre.
const ref = (uid: string, authTime: number) => db.doc(`revoked_sessions/${uid}_${authTime}`);
export const revokeSession = (uid: string, authTime: number) => ref(uid, authTime).set({ uid, authTime, at: Date.now() });
export const sessionRevoked = async (uid: string, authTime: number) => (await ref(uid, authTime).get()).exists;
