import { adminAuth, db } from '@/lib/firebase-admin';
import { fail } from '@/lib/auth';
import { revokeSession } from '@/lib/sessions';
import { info } from '@/lib/log';
// Déconnexion de CETTE session seulement : le serveur la note comme fermée et vérifie cette liste à chaque requête (lib/auth.ts, lib/caisse/shop.ts).
// Le jeton actuel, ses renouvellements et toute copie sont refusés (401 invalid_token). Les autres connexions (La caisse, un autre appareil) restent ouvertes.
// La fermeture de TOUTES les sessions (mot de passe changé, compte suspendu) reste faite par revokeRefreshTokens là où ces actions ont lieu.
export async function POST(req: Request) {
  try {
    const t = req.headers.get('authorization')?.replace(/^Bearer /, ''); if (!t) return Response.json({ ok: true });   // déjà déconnecté : rien à fermer
    const dec = await adminAuth.verifyIdToken(t).catch(() => null); if (!dec) return Response.json({ ok: true });      // jeton expiré ou invalide
    await revokeSession(dec.uid, dec.auth_time);
    const mfa = db.doc(`mfa_sessions/${dec.uid}`);                                                                     // la double authentification de cette session est oubliée, pas celle d'une autre
    if ((await mfa.get()).data()?.authTime === dec.auth_time) await mfa.delete().catch(() => {});
    info('auth.logout', { uid: dec.uid });
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
