import { HttpError } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { requireShop, guard } from '@/lib/caisse/shop';
import { checkPay } from '@/lib/caisse/pay';
export const GET = guard(async (req, ctx) => { const a = await requireShop(req); const id = String((await ctx.params).id); if (!/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpError(404, 'not_found'); const p = (await db.doc(`caisse_pays/${id}`).get()).data(); if (!p || p.shopId !== a.uid) throw new HttpError(404, 'not_found'); return Response.json(await checkPay(id)); });
