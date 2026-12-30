import { z } from 'zod';
import { fail, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { enc } from '@/lib/apikey';
import { audit, merchantLabel } from '@/lib/audit';
import { SITE } from '@/lib/site';
import { exConfig, exReady, exRef, view } from '@/lib/exchange/transak';
export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await exConfig();
    const all = (await db.collection('exchange_orders').get()).docs.map(d => ({ id: d.id, o: d.data() })).filter(r => r.o.providerId).sort((a, b) => b.o.createdAtMs - a.o.createdAtMs);
    const names = new Map<string, string>(); for (const uid of new Set(all.slice(0, 100).map(r => r.o.merchantId as string))) names.set(uid, await merchantLabel(uid));
    return Response.json({ settings: { on: c.on, apiKey: c.apiKey }, hasSecret: !!c.apiSecretEnc, ready: exReady(c), webhookUrl: `${SITE}/api/webhooks/transak`,
      stats: { count: all.length, completed: all.filter(r => r.o.status === 'completed').length, feesUsd: all.filter(r => r.o.status === 'completed').reduce((a, r) => a + (r.o.partnerFeeUsd ?? 0), 0) },
      items: all.slice(0, 100).map(r => ({ ...view(r.id, r.o), user: names.get(r.o.merchantId) })) });
  } catch (e) { return fail(e); }
}
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { apiSecret, ...b } = z.object({ on: z.boolean(), apiKey: z.string().max(100), apiSecret: z.string().max(200) }).partial().parse(await req.json());
    await exRef().set({ ...b, ...(b.apiKey !== undefined ? { apiKey: b.apiKey.trim() } : {}), ...(apiSecret ? { apiSecretEnc: enc(apiSecret.trim()) } : {}) }, { merge: true });
    await audit(u.uid, 'exchange.settings', { fields: Object.keys(b) });
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
