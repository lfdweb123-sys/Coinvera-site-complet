import { fail } from '@/lib/auth';
import { publicOrder } from '@/lib/caisse/orders';
import { ipOf, rateLimit } from '@/lib/ratelimit';
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) { try { await rateLimit('cspo_' + ipOf(req), 120, 60); return Response.json(await publicOrder((await ctx.params).id)); } catch (e) { return fail(e); } }
