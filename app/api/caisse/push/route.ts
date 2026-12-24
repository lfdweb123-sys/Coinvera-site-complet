import { z } from 'zod';
import { requireShop, guard } from '@/lib/caisse/shop';
import { dropSub, saveSub, isPushEndpoint } from '@/lib/caisse/push';
import { dropDevice, isFid, saveDevice, signOutDevice } from '@/lib/push';
import { rateLimit } from '@/lib/ratelimit';
const S = z.object({ endpoint: z.string().url().max(600).refine(isPushEndpoint), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });
const F = z.object({ fid: z.string().refine(isFid) });   // Firebase Cloud Messaging
export const POST = guard(async req => { const a = await requireShop(req); await rateLimit('cspush_' + a.uid, 60, 3600); const b = z.union([F, S]).parse(await req.json()); if ('fid' in b) await saveDevice(a.uid, 'caisse', b.fid); else await saveSub(a.uid, b); return Response.json({ ok: true }); });
export const DELETE = guard(async req => { const a = await requireShop(req); const b = z.union([F, z.object({ endpoint: z.string().max(600) })]).parse(await req.json()); if ('fid' in b) await dropDevice(a.uid, b.fid); else await dropSub(a.uid, b.endpoint); return Response.json({ ok: true }); });
export const PATCH = guard(async req => { const a = await requireShop(req); await signOutDevice(a.uid, F.parse(await req.json()).fid); return Response.json({ ok: true }); });
