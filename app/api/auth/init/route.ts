import { sessionRevoked } from '@/lib/sessions';
import { isBlocked } from '@/lib/login-methods';
import { z } from 'zod';
import { adminAuth, db } from '@/lib/firebase-admin';
import { createMerchantProfile } from '@/lib/merchant-profile';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { info } from '@/lib/log';
import { requireHuman } from '@/lib/turnstile';
const Body = z.object({ fullName: z.string().min(2).max(80), company: z.string().max(120).optional().default(''), turnstileToken: z.string().max(2048).optional(), captchaTicket: z.string().max(200).optional() });
// Cree le profil marchand (idempotent). Role toujours 'merchant' : l'admin n'est attribuable que par script serveur.
export async function POST(req: Request) {
  try {
    await rateLimit('init_' + ipOf(req), 20, 3600);
    const t = req.headers.get('authorization')?.replace(/^Bearer /, ''); if (!t) throw new HttpError(401, 'unauthenticated');
    const dec = await adminAuth.verifyIdToken(t).catch(() => { throw new HttpError(401, 'invalid_token'); });
    if (await sessionRevoked(dec.uid, dec.auth_time)) throw new HttpError(401, 'invalid_token');
    const b = Body.parse(await req.json());
    // Création de profil réservée aux connexions Google / GitHub dont l'adresse est vérifiée par le fournisseur : l'inscription par e-mail passe par /api/auth/signup-start puis /signup-complete.
    const ex = await db.doc(`merchants/${dec.uid}`).get();
    if (ex.exists) { if (isBlocked(ex.data(), (dec.firebase as any)?.sign_in_provider)) throw new HttpError(401, 'login_method_disabled'); return Response.json({ ok: true }); }
    if (!dec.email_verified) throw new HttpError(403, 'email_not_verified');
    await requireHuman({ token: b.turnstileToken, ticket: b.captchaTicket }, ipOf(req), HttpError);   // vérification anti-robot (quand Turnstile est configuré)
    await createMerchantProfile(dec.uid, dec.email as string, b.fullName, b.company, { emailVerified: true }); info('auth.merchant_created', { uid: dec.uid, email: dec.email });
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
