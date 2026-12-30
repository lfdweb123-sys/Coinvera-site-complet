import { z } from 'zod';
import { fail, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { enc } from '@/lib/apikey';
import { audit, merchantLabel } from '@/lib/audit';
import { ipReady, subsConfig, subsRef, vpnReady } from '@/lib/subs/config';
import { adminAction } from '@/lib/subs/orders';
export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await subsConfig();
    const subs = (await db.collection('subscriptions').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const renewals = (await db.collection('subs_renewals').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    const names = new Map<string, string>(); for (const uid of new Set(subs.slice(0, 100).map(s => s.merchantId as string))) names.set(uid, await merchantLabel(uid));
    const paid = [...subs, ...renewals].filter(o => o.money === 'charged'), sum = (k: string) => paid.reduce((a, o) => a + (o[k] ?? 0), 0);
    const { vpnKeyEnc, ipTokenEnc, ...settings } = c;
    return Response.json({ settings, hasVpnKey: !!vpnKeyEnc, hasIpToken: !!ipTokenEnc, ready: { vpn: vpnReady(c), ip: ipReady(c) },
      stats: { active: subs.filter(s => s.status === 'active').length, open: subs.filter(s => ['pending', 'processing'].includes(s.status)).length, volume: sum('chargeUnits'), revenue: sum('chargeUnits') - sum('costUnits') },
      renewals: renewals.filter(r => r.money === 'reserved').map(r => ({ id: r.id, subId: r.subId, priceUnits: r.chargeUnits })),
      items: subs.slice(0, 100).map(s => ({ id: s.id, user: names.get(s.merchantId), kind: s.kind, title: s.title, status: s.status, money: s.money, priceUnits: s.totalUnits, expiresAt: s.expiresAt, createdAtMs: s.createdAtMs, answers: s.answers ?? {} })) });
  } catch (e) { return fail(e); }
}
const Body = z.object({ vpnOn: z.boolean(), vpnKey: z.string().max(200), vpnGroupId: z.string().max(20), vpnMonthlyUsd: z.number().min(0).max(100), vpnAppUrl: z.union([z.literal(''), z.string().url().max(300).startsWith('https://')]), vpnGuide: z.string().max(2000), vpnFeatures: z.string().max(1000), ipOn: z.boolean(), ipToken: z.string().max(300), marginBps: z.number().int().min(100).max(30000), minMarginUsd: z.number().min(0).max(50) }).partial();
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { vpnKey, ipToken, ...b } = Body.parse(await req.json());
    await subsRef().set({ ...b, ...(vpnKey ? { vpnKeyEnc: enc(vpnKey.trim()) } : {}), ...(ipToken ? { ipTokenEnc: enc(ipToken.trim()) } : {}) }, { merge: true });
    await audit(u.uid, 'subs.settings', { fields: Object.keys(b) });
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireAdmin(req); const b = z.object({ action: z.enum(['check', 'confirm', 'refund', 'revoke']), id: z.string().max(200) }).parse(await req.json());
    await adminAction(b.id, b.action); await audit(u.uid, 'subs.' + b.action, b);
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
