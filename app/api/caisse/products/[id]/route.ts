import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { requireShop, guard } from '@/lib/caisse/shop';
import { ProductZ } from '@/lib/caisse/orders';
const own = async (uid: string, ctx: any) => { const id = String((await ctx.params).id); if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new HttpError(404, 'not_found'); const r = db.doc(`caisse_products/${id}`); const d = (await r.get()).data(); if (!d || d.shopId !== uid) throw new HttpError(404, 'not_found'); return r; };
export const PUT = guard(async (req, ctx) => { const a = await requireShop(req, { sub: true }); const r = await own(a.uid, ctx); const b = ProductZ.partial().parse(await req.json()); await r.update(JSON.parse(JSON.stringify(b))); return Response.json({ ok: true }); });
export const DELETE = guard(async (req, ctx) => { const a = await requireShop(req); const r = await own(a.uid, ctx); await r.delete(); return Response.json({ ok: true }); });
