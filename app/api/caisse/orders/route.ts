import { requireShop, guard } from '@/lib/caisse/shop';
import { OrderZ, createOrder, listOrders } from '@/lib/caisse/orders';
import { rateLimit } from '@/lib/ratelimit';
import { CAISSE_URL } from '@/lib/caisse/url';
import { sendOrderWa } from '@/lib/caisse/wa';
export const GET = guard(async req => { const a = await requireShop(req); return Response.json({ items: await listOrders(a.uid), cur: a.shop.cur, base: CAISSE_URL }); });
export const POST = guard(async req => { const a = await requireShop(req, { sub: true }); await rateLimit('csord_' + a.uid, 120, 3600); const b = OrderZ.parse(await req.json()); const o = await createOrder(a.shop, b, 'caisse');
  // Envoi automatique du lien : uniquement pour une vente saisie par le marchand (jamais depuis le catalogue public, où n'importe qui pourrait saisir un numéro).
  const wa = b.customerPhone ? await sendOrderWa(o.id, { no: o.no, phone: b.customerPhone }, a.shop, 'cod') : null;
  return Response.json({ ...o, url: `${CAISSE_URL}/p/${o.id}`, wa }, { status: 201 }); });
