import { z } from 'zod';
import { requireShop, guard } from '@/lib/caisse/shop';
import { confirmOtpPay } from '@/lib/caisse/pay';
import { rateLimit } from '@/lib/ratelimit';
export const POST = guard(async (req, ctx) => { const a = await requireShop(req); await rateLimit('csotp_' + a.uid, 20, 600); const b = z.object({ otp: z.string().max(10) }).parse(await req.json()); return Response.json(await confirmOtpPay(String((await ctx.params).id), b.otp, { shopId: a.uid })); });
