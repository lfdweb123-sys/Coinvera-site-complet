import { z } from 'zod';
import { requireShop, guard } from '@/lib/caisse/shop';
import { requestWithdrawal } from '@/lib/caisse/withdraw';
import { rateLimit } from '@/lib/ratelimit';
export const POST = guard(async req => { const a = await requireShop(req, { verified: true }); await rateLimit('cswd_' + a.uid, 5, 3600); const { amount } = z.object({ amount: z.number().int().positive().max(100_000_000) }).parse(await req.json()); return Response.json({ id: await requestWithdrawal(a.shop, amount) }, { status: 201 }); });
