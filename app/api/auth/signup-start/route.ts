import { z } from 'zod';
import { fail } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { normEmail, startSignup } from '@/lib/signup';
const Body = z.object({ email: z.string().email().max(254), fullName: z.string().trim().min(2).max(80), resend: z.boolean().optional() });
// Étape 1 de l'inscription par e-mail : envoie le code. Aucun compte n'est créé.
export async function POST(req: Request) {
  try {
    await rateLimit('signup_' + ipOf(req), 15, 3600);
    const b = Body.parse(await req.json()), email = normEmail(b.email);
    await startSignup({ email, fullName: b.fullName }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
