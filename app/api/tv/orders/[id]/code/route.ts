import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { codes } from '@/lib/tv/orders';
// Code d'une carte cadeau : uniquement pour l'acheteur connecté (un administrateur ne peut pas le lire), jamais mis en cache ni journalisé.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`tvk_${u.uid}`, 30, 600);
    return Response.json({ codes: await codes(u.uid, (await ctx.params).id) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
