import { z } from 'zod';
import { hasFeature, SAFE_TEXT } from '@/lib/caisse/config';
import { HttpError } from '@/lib/auth';
import { requireShop, shopRef, shopView, guard } from '@/lib/caisse/shop';
const B = z.object({ name: z.string().trim().min(2).max(60).regex(SAFE_TEXT).optional(), phone: z.string().trim().min(6).max(20).regex(SAFE_TEXT).optional(), catalogOpen: z.boolean().optional(), waAuto: z.boolean().optional(), brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(), welcome: z.string().trim().max(200).regex(SAFE_TEXT).nullable().optional() });
export const PUT = guard(async req => {
  const a = await requireShop(req); const b = B.parse(await req.json()); const patch: Record<string, any> = {}; for (const k of ['name', 'phone', 'catalogOpen', 'waAuto'] as const) if (b[k] !== undefined) patch[k] = b[k];
  if (b.brandColor !== undefined || b.welcome !== undefined) { if (!hasFeature(a.shop.plan, 'brand') || !a.shop.subUntil || a.shop.subUntil < Date.now()) throw new HttpError(402, 'caisse_plan_feature'); if (b.brandColor !== undefined) patch.brandColor = b.brandColor; if (b.welcome !== undefined) patch.welcome = b.welcome || null; }
  if (Object.keys(patch).length) await shopRef(a.uid).update(patch); return Response.json({ shop: shopView({ ...a.shop, ...patch }, a.emailVerified) });
});
