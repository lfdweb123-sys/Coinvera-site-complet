import { guard } from '@/lib/scarab/http';
import { rateLimit } from '@/lib/ratelimit';
import { ACCOUNT, requestAccount } from '@/lib/bank';
export const POST = guard(async (req, _c, u) => { const b = ACCOUNT.parse(await req.json()); await rateLimit('bankacc_' + u.uid, 6, 86400); return Response.json({ id: await requestAccount(u.uid, b) }, { status: 202 }); }, { allowDisabled: true });
