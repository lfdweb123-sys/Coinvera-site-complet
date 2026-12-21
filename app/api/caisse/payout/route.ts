import { requireShop, guard } from '@/lib/caisse/shop';
import { PayoutZ, setPayout } from '@/lib/caisse/withdraw';
import { rateLimit } from '@/lib/ratelimit';
export const PUT = guard(async req => { const a = await requireShop(req, { verified: true }); await rateLimit('cspo_' + a.uid, 6, 3600); return Response.json({ payout: await setPayout(a.shop, PayoutZ.parse(await req.json())), lockedUntil: Date.now() + 24 * 3600_000 }); });
