import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { CONTACT, contactTeam } from '@/lib/ai/contact';
// Envoi confirmé par l'utilisateur d'un message préparé par Coinvera AI. Compte connecté uniquement.
export async function POST(req: Request) {
  try { const u = await requireUser(req); if (u.role === 'admin') throw new HttpError(403, 'forbidden');
    await rateLimit('aic_h_' + u.uid, 3, 3600); await rateLimit('aic_d_' + u.uid, 8, 86400);
    const b = CONTACT.parse(await req.json());
    return Response.json(await contactTeam({ uid: u.uid, email: String(u.email ?? u.merchant.email ?? ''), fullName: u.merchant.fullName, company: u.merchant.company }, b)); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
