import { z } from 'zod';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { issueTicket, requireTurnstile, turnstileConfigured } from '@/lib/turnstile';
// Vérifie le jeton Turnstile de la page de connexion avant la tentative d'authentification.
export async function POST(req: Request) {
  try {
    await rateLimit('authcap_' + ipOf(req), 60, 600);
    const b = z.object({ token: z.string().max(2048) }).parse(await req.json());
    await requireTurnstile(b.token, ipOf(req), HttpError); return Response.json({ ok: true, ticket: turnstileConfigured() ? issueTicket() : null });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'captcha_invalid' }, { status: 400 }) : fail(e); }
}
