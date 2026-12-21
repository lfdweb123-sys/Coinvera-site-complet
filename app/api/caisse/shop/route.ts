import { z } from 'zod';
import { requireShop, shopRef, shopView, guard } from '@/lib/caisse/shop';
const B = z.object({ name: z.string().trim().min(2).max(60).optional(), phone: z.string().trim().min(6).max(20).optional(), catalogOpen: z.boolean().optional() });
export const PUT = guard(async req => {
  const a = await requireShop(req); const b = B.parse(await req.json()); const patch: Record<string, any> = {}; for (const k of ['name', 'phone', 'catalogOpen'] as const) if (b[k] !== undefined) patch[k] = b[k];
  if (Object.keys(patch).length) await shopRef(a.uid).update(patch); return Response.json({ shop: shopView({ ...a.shop, ...patch }, a.emailVerified) });
});
