import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { requireHuman } from '@/lib/turnstile';
import { normEmail, signupKey, startSignup } from '@/lib/signup';
const Body = z.object({ email: z.string().email().max(254), fullName: z.string().trim().min(2).max(80), resend: z.boolean().optional(), turnstileToken: z.string().max(2048).optional(), captchaTicket: z.string().max(200).optional() });
// Étape 1 de l'inscription par e-mail : envoie le code. Aucun compte n'est créé.
export async function POST(req: Request) {
  try {
    await rateLimit('signup_' + ipOf(req), 15, 3600);
    const b = Body.parse(await req.json()), email = normEmail(b.email);
    // Un renvoi du code n'exige pas un nouveau contrôle anti-robot, mais seulement si un premier envoi (déjà contrôlé) existe pour cette adresse.
    const resend = b.resend && (await db.doc(`otp_codes/verify_${signupKey(email)}`).get()).exists;
    if (!resend) await requireHuman({ token: b.turnstileToken, ticket: b.captchaTicket }, ipOf(req), HttpError);
    await startSignup({ email, fullName: b.fullName }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
