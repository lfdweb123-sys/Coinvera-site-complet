import { requireShop, guard } from '@/lib/caisse/shop';
import { OrderZ, createOrder, listOrders } from '@/lib/caisse/orders';
import { rateLimit } from '@/lib/ratelimit';
import { CAISSE_URL } from '@/lib/caisse/url';
export const GET = guard(async req => { const a = await requireShop(req); return Response.json({ items: await listOrders(a.uid), cur: a.shop.cur, base: CAISSE_URL }); });
export const POST = guard(async req => { const a = await requireShop(req, { sub: true }); await rateLimit('csord_' + a.uid, 120, 3600); const o = await createOrder(a.shop, OrderZ.parse(await req.json()), 'caisse'); return Response.json({ ...o, url: `${CAISSE_URL}/p/${o.id}` }, { status: 201 }); });
