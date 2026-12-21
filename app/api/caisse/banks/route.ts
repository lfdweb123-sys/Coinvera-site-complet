import { requireShop, guard } from '@/lib/caisse/shop';
import { ngBanks } from '@/lib/caisse/payout';
import { HttpError } from '@/lib/auth';
export const GET = guard(async req => { const a = await requireShop(req); if (a.shop.cc !== 'NG') throw new HttpError(404, 'not_found'); return Response.json({ banks: await ngBanks() }); });
