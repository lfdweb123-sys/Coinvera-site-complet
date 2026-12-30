import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { access, newPassword, renew, renewalPrice } from '@/lib/subs/orders';
import { ProviderError, UnknownError } from '@/lib/subs/providers';
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('access') }), z.object({ action: z.literal('password') }),
  z.object({ action: z.literal('quote'), months: z.number().int().positive().optional() }),
  z.object({ action: z.literal('renew'), months: z.number().int().positive().optional(), requestId: z.string().regex(/^[A-Za-z0-9-]{8,60}$/), maxUnits: z.number().int().positive() }),
]);
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json()); const { id } = await ctx.params; await rateLimit(`suba_${u.uid}`, 30, 600);
    const out = b.action === 'access' ? await access(u.uid, id) : b.action === 'password' ? (await newPassword(u.uid, id), { ok: true }) : b.action === 'quote' ? { priceUnits: (await renewalPrice(u.uid, id, b.months)).priceUnits } : await renew(u.uid, id, b);
    return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e instanceof ProviderError || e instanceof UnknownError ? new HttpError(502, 'subs_unavailable') : e); }
}
