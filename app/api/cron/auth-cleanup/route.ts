import { cronAllowed } from '@/lib/cron';
import { adminAuth, db } from '@/lib/firebase-admin';
import { info } from '@/lib/log';
// Supprime les « coquilles » d'authentification : utilisateurs Firebase créés directement par e-mail / mot de passe (sans passer par notre inscription), jamais vérifiés,
// vieux de plus de 24 h et SANS profil marchand ni compte administrateur. Rien d'autre n'est touché : comptes vérifiés, Google / GitHub, profils existants, administrateurs.
export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('forbidden', { status: 403 });
  const cutoff = Date.now() - 24 * 3600_000; let token: string | undefined, scanned = 0, removed = 0;
  for (let page = 0; page < 10; page++) {
    const r = await adminAuth.listUsers(1000, token); token = r.pageToken; scanned += r.users.length;
    const cand = r.users.filter(u => !u.emailVerified && !u.customClaims?.role && u.providerData.length > 0 && u.providerData.every(p => p.providerId === 'password') && Date.parse(u.metadata.creationTime) < cutoff);
    for (let i = 0; i < cand.length; i += 100) {
      const part = cand.slice(i, i + 100), snaps = await db.getAll(...part.flatMap(u => [db.doc(`merchants/${u.uid}`), db.doc(`admins/${u.uid}`), db.doc(`caisse_shops/${u.uid}`)]));
      const orphans = part.filter((_, k) => !snaps[3 * k].exists && !snaps[3 * k + 1].exists && !snaps[3 * k + 2].exists);   // une boutique de la caisse n'est jamais supprimée
      if (orphans.length) removed += (await adminAuth.deleteUsers(orphans.map(u => u.uid))).successCount;
    }
    if (!token) break;
  }
  info('cron.auth_cleanup', { scanned, removed }); return Response.json({ ok: true, scanned, removed });
}
