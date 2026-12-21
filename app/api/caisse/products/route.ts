import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { requireShop, guard } from '@/lib/caisse/shop';
import { planOf } from '@/lib/caisse/config';
import { ProductZ } from '@/lib/caisse/orders';
export const GET = guard(async req => { const a = await requireShop(req); const l = (await db.collection('caisse_products').where('shopId', '==', a.uid).limit(500).get()).docs.map(d => ({ id: d.id, ...(({ shopId, ...r }) => r)(d.data() as any) })); return Response.json({ items: l.sort((x: any, y: any) => (y.createdAt ?? 0) - (x.createdAt ?? 0)) }); });
export const POST = guard(async req => {
  const a = await requireShop(req, { sub: true }); const b = ProductZ.parse(await req.json()); const plan = planOf(a.shop.plan);
  if (plan?.products != null) { const n = (await db.collection('caisse_products').where('shopId', '==', a.uid).count().get()).data().count; if (n >= plan.products) throw new HttpError(402, 'caisse_plan_products'); }
  const id = crypto.randomBytes(8).toString('base64url'); await db.doc(`caisse_products/${id}`).set({ shopId: a.uid, name: b.name, price: b.price, active: b.active !== false, createdAt: Date.now() }); return Response.json({ id }, { status: 201 });
});
