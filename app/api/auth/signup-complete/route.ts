import { z } from 'zod';
import { fail } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { completeSignup } from '@/lib/signup';
import { info } from '@/lib/log';
const Body = z.object({ email: z.string().email().max(254), code: z.string().regex(/^\d{6}$/), password: z.string().min(8).max(128), fullName: z.string().trim().min(2).max(80), company: z.string().trim().max(120).optional().default('') });
// Étape 2 : le code est vérifié ET SEULEMENT ENSUITE le compte est créé (déjà vérifié). Mauvais code : rien n'est créé.
export async function POST(req: Request) {
  try {
    await rateLimit('signupc_' + ipOf(req), 30, 3600);
    const b = Body.parse(await req.json()), r = await completeSignup(b); info(r.linked ? 'auth.password_linked' : 'auth.signup_completed', { uid: r.uid }); return Response.json({ ok: true }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
