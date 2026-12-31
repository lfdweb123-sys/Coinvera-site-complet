import { z } from 'zod';
import { fail, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { audit, merchantLabel } from '@/lib/audit';
import { enc } from '@/lib/apikey';
import { minutePrice, planCost, translateConfig, translateRef, sellablePlans } from '@/lib/calls/config';
const usd = z.number().min(0).max(10_000);
const Body = z.object({ on: z.boolean(), phoneOn: z.boolean(), openaiKey: z.string().max(300).optional(), perMinuteUsd: z.number().positive().max(5), streamUsd: usd, marginBps: z.number().int().min(100).max(50_000), minMarginUsd: usd,
  callerId: z.union([z.literal(''), z.string().regex(/^\+[1-9]\d{6,14}$/)]), maxRateUsd: usd, plans: z.array(z.object({ id: z.string().regex(/^[a-z0-9]{1,30}$/), name: z.string().min(2).max(60), minutes: z.number().int().min(1).max(100_000), days: z.number().int().min(1).max(400), priceUsd: usd })).max(10) });
export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await translateConfig(), { openaiKeyEnc, ...rest } = c, live = new Set(sellablePlans(c).map(p => p.id));
    const rows = (await db.collection('translate_sessions').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 100);
    const names = new Map<string, string>(); for (const uid of new Set(rows.map(r => r.ownerId as string))) names.set(uid, await merchantLabel(uid));
    return Response.json({ settings: rest, keySet: !!openaiKeyEnc, minuteUnits: minutePrice(c).sell, plans: c.plans.map(p => ({ ...p, sellable: live.has(p.id), costUsd: planCost(c, p) / 1e6 })),
      sessions: rows.map(s => ({ id: s.id, user: names.get(s.ownerId), mode: s.mode, status: s.status, langs: `${s.langA} / ${s.langB}`, minutes: s.usedMinutes ?? null, finalUnits: s.finalUnits ?? null, createdAtMs: s.createdAtMs })) });
  } catch (e) { return fail(e); }
}
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { openaiKey, ...b } = Body.parse(await req.json());
    await translateRef().set({ ...b, ...(openaiKey ? { openaiKeyEnc: enc(openaiKey.trim()) } : {}) }, { merge: true });
    await audit(u.uid, 'translate.settings', { on: b.on, phoneOn: b.phoneOn, keyChanged: !!openaiKey });
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
