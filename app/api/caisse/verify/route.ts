import { z } from 'zod';
import { adminAuth, db } from '@/lib/firebase-admin';
import { requireCaisseUser, guard } from '@/lib/caisse/shop';
import { issueCode, checkCode } from '@/lib/codes';
import { rateLimit } from '@/lib/ratelimit';
// Confirmation de l'adresse e-mail par code à 6 chiffres (même mécanisme que le site). POST sans corps : envoie le code ; POST {code} : le vérifie.
export const POST = guard(async req => {
  const a = await requireCaisseUser(req); if (a.emailVerified) return Response.json({ already: true });
  const raw = await req.json().catch(() => ({})); const code = (raw as any)?.code;
  if (code === undefined) { await issueCode(a.uid, 'verify', a.email, a.shop?.name ?? '', true); return Response.json({ ok: true }); }
  await rateLimit('csvc_' + a.uid, 20, 600); const c = z.string().regex(/^\d{6}$/).parse(code); await checkCode(a.uid, 'verify', c);
  await adminAuth.updateUser(a.uid, { emailVerified: true }); if (a.shop) await db.doc(`caisse_shops/${a.uid}`).update({ emailVerified: true }); return Response.json({ ok: true });
});
