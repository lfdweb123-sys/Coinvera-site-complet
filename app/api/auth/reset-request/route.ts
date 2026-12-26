import { z } from 'zod';
import { adminAuth, db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { issueCode } from '@/lib/codes';
import { requireTurnstile } from '@/lib/turnstile';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { info } from '@/lib/log';
// Utilisateur connecté (Paramètres) : son jeton de session doit porter la même adresse que celle demandée.
async function ownAccount(req: Request, email: string) {
  const t = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]; if (!t) return false;
  try { return (await adminAuth.verifyIdToken(t, true)).email?.toLowerCase() === email.toLowerCase(); } catch { return false; }
}
// Reponse identique que le compte existe ou non (pas d'enumeration de comptes).
export async function POST(req: Request) {
  try { await rateLimit('rr_' + ipOf(req), 10, 3600); const { email, turnstileToken, app } = z.object({ email: z.string().email(), turnstileToken: z.string().max(2048).optional(), app: z.enum(['caisse']).optional() }).parse(await req.json());
    if (!(await ownAccount(req, email))) await requireTurnstile(turnstileToken, ipOf(req), HttpError);   // vérification anti-robot, sauf pour l'utilisateur connecté qui change son propre mot de passe
    try { const u = await adminAuth.getUserByEmail(email); const m = (await db.doc(`merchants/${u.uid}`).get()).data(); // La caisse a ses propres boutiques : un vendeur n'a pas forcément de profil marchand, il doit quand même recevoir son code.
      if (app === 'caisse') await issueCode(u.uid, 'reset', email, (await db.doc(`caisse_shops/${u.uid}`).get()).data()?.name ?? m?.fullName ?? '', true);
      else if (m) await issueCode(u.uid, 'reset', email, m.fullName); else info('reset.no_merchant', {}); }
    catch (e) { if (e instanceof HttpError && e.status === 429) { /* silencieux */ } else info('reset.no_account_or_error', { reason: (e as any)?.code ?? (e as Error).message }); }
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
