import { guard } from '@/lib/scarab/http';
import { rateLimit } from '@/lib/ratelimit';
import { CUSTOMER, registerCustomer } from '@/lib/bank';
export const POST = guard(async (req, _c, u) => { const b = CUSTOMER.parse(await req.json()); await rateLimit('bankcust_' + u.uid, 5, 86400); return Response.json({ customer: await registerCustomer(u.uid, b) }, { status: 201 }); }, { allowDisabled: true });
