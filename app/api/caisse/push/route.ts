import { z } from 'zod';
import { requireShop, guard } from '@/lib/caisse/shop';
import { dropSub, saveSub } from '@/lib/caisse/push';
const S = z.object({ endpoint: z.string().url().max(600), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });
export const POST = guard(async req => { const a = await requireShop(req); await saveSub(a.uid, S.parse(await req.json())); return Response.json({ ok: true }); });
export const DELETE = guard(async req => { const a = await requireShop(req); const { endpoint } = z.object({ endpoint: z.string().max(600) }).parse(await req.json()); await dropSub(a.uid, endpoint); return Response.json({ ok: true }); });
