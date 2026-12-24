import { notifyShop } from '@/lib/caisse/push';
import { SAFE_TEXT } from '@/lib/caisse/config';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { createOrder } from '@/lib/caisse/orders';
import type { Shop } from '@/lib/caisse/shop';
const B = z.object({ customerName: z.string().trim().min(1).max(80).regex(SAFE_TEXT), customerPhone: z.string().trim().max(30).regex(/^[0-9+ ().-]*$/).optional(), customerEmail: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)), lines: z.array(z.object({ productId: z.string().max(40), qty: z.number().int().min(1).max(99) })).min(1).max(30) });
// Commande passée par un client depuis le catalogue : les PRIX viennent de la base (jamais du navigateur).
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try { const slug = (await ctx.params).slug; if (!/^[a-z0-9-]{1,40}$/.test(slug)) throw new HttpError(404, 'not_found'); await rateLimit('csco_' + ipOf(req), 10, 600); const b = B.parse(await req.json());
    const u = (await db.doc(`caisse_slugs/${slug}`).get()).data(); if (!u) throw new HttpError(404, 'not_found'); const s = { ...((await db.doc(`caisse_shops/${u.uid}`).get()).data() as Shop), uid: u.uid as string }; if (s.catalogOpen === false) throw new HttpError(409, 'caisse_shop_closed');
    const ids = [...new Set(b.lines.map(l => l.productId))].filter(i => /^[A-Za-z0-9_-]{6,40}$/.test(i)); if (!ids.length) throw new HttpError(400, 'caisse_empty'); const docs = await db.getAll(...ids.map(i => db.doc(`caisse_products/${i}`))); const by = new Map(docs.filter(d => d.exists && d.data()!.shopId === u.uid && d.data()!.active).map(d => [d.id, d.data()!]));
    const items = b.lines.map(l => { const p = by.get(l.productId); if (!p) throw new HttpError(400, 'caisse_empty'); return { name: String(p.name), price: Number(p.price), qty: l.qty }; });
    const o = await createOrder(s, { customerName: b.customerName, customerPhone: b.customerPhone, customerEmail: b.customerEmail, items }, 'catalogue');
    await notifyShop(s.uid, { title: 'Nouvelle commande', body: `${b.customerName} a commandé dans votre catalogue (${items.reduce((n, i) => n + i.qty, 0)} article(s)).`, url: '/app/commandes', email: s.email, name: s.name });
    return Response.json({ id: o.id }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
