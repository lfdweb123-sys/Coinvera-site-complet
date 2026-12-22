import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { requireShop, guard } from '@/lib/caisse/shop';
import { cancelOrder, ownedOrder } from '@/lib/caisse/orders';
import { remindOrder } from '@/lib/caisse/cron';
import { rateLimit } from '@/lib/ratelimit';
const id = async (ctx: any) => String((await ctx.params).id);
export const POST = guard(async (req, ctx) => {
  const a = await requireShop(req, { sub: true }); const i = await id(ctx); const b = z.object({ action: z.enum(['cancel', 'remind']) }).parse(await req.json()); const o = await ownedOrder(a.uid, i);
  if (b.action === 'cancel') { await cancelOrder(a.uid, i); return Response.json({ ok: true }); }
  if (o.status !== 'unpaid') throw new HttpError(409, 'caisse_order_paid'); if (!o.customer?.email && !o.customer?.phone) throw new HttpError(400, 'caisse_remind_none');
  if (Date.now() - (o.lastReminderAt ?? 0) < 3600_000) throw new HttpError(429, 'caisse_remind_soon'); await rateLimit('csrem_' + a.uid, 60, 3600);
  const r = await remindOrder(i, o, a.shop, true); return Response.json({ ok: r.email || !!r.wa?.sent, ...r });
});
