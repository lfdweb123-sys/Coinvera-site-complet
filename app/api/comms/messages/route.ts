import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { cancelMessage, quote, sendMessage } from '@/lib/comms/sms';
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const Body = z.object({ action: z.enum(['quote', 'send']), channel: z.enum(['sms', 'whatsapp']), to: z.array(z.string().min(6).max(24)).min(1).max(100), body: z.string().max(1600).default(''), from: z.string().max(20).optional(), templateId: z.string().max(100).regex(/^[\w-]*$/).optional(), requestId: z.string().max(64).optional(), maxUnits: z.number().int().positive().optional(), mediaUrl: z.string().url().max(1000).startsWith('https://').optional(), sendAt: z.number().int().positive().optional() });
export async function GET(req: Request) {
  try { const u = await requireUser(req); const q = new URL(req.url).searchParams, channel = q.get('channel') === 'whatsapp' ? 'whatsapp' : 'sms';
    const s = await db.collection('comms_messages').where('merchantId', '==', u.uid).get();
    let rows = s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(m => m.channel === channel).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const dir = q.get('dir'); if (dir === 'in' || dir === 'out') rows = rows.filter(m => m.dir === dir);
    const sent = rows.filter(m => m.dir === 'out');
    const stats = { sent: sent.length, delivered: sent.filter(m => ['delivered', 'read'].includes(m.status)).length, failed: sent.filter(m => ['failed', 'undelivered'].includes(m.status)).length, received: rows.length - sent.length, spentUnits: sent.filter(m => m.money === 'charged').reduce((a, m) => a + (m.chargeUnits ?? 0), 0) };
    const find = (q.get('q') ?? '').toLowerCase(); if (find) rows = rows.filter(m => `${m.from} ${m.to} ${m.body}`.toLowerCase().includes(find));
    const page = Math.max(1, Number(q.get('page')) || 1);
    return Response.json({ total: rows.length, page, stats, items: rows.slice((page - 1) * 20, page * 20).map(m => ({ id: m.id, dir: m.dir, from: m.from, to: m.to, peer: m.peer, body: m.body, status: m.status, priceUnits: m.money === 'charged' || m.money === 'reserved' ? m.chargeUnits : 0, error: m.error ?? null, media: (m.media ?? []).length, attached: !!m.mediaUrl, sendAt: m.sendAt ?? null, createdAtMs: m.createdAtMs })) });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json()); await rateLimit('cmsend_' + u.uid, b.action === 'send' ? 30 : 60, 60);
    const to = [...new Set(b.to)];
    if (b.action === 'quote') {
      let total = 0, seg = 0; const errors: { to: string; error: string }[] = [];
      for (const n of to) { try { const x = await quote(u.uid, b.channel, { to: n, body: b.body, from: b.from, templateId: b.templateId, mediaUrl: b.mediaUrl }); total += x.priceUnits; seg = Math.max(seg, x.segments); } catch (e) { errors.push({ to: n, error: (e as Error).message }); } }
      return Response.json({ totalUnits: total, segments: seg, count: to.length - errors.length, errors });
    }
    if (!b.requestId) return Response.json({ error: 'invalid_request' }, { status: 400 });
    const results: any[] = []; let spent = 0;
    for (const n of to) {
      try { const r = await sendMessage(u.uid, b.channel, { to: n, body: b.body, from: b.from, templateId: b.templateId, mediaUrl: b.mediaUrl, sendAt: b.sendAt, requestId: b.requestId, maxUnits: b.maxUnits === undefined ? undefined : b.maxUnits - spent }); spent += r.priceUnits; results.push({ to: n, status: r.status }); }
      catch (e) { if (to.length === 1) throw e; results.push({ to: n, status: 'failed', error: (e as Error).message }); }
    }
    return Response.json({ results }, { status: 201 });
  } catch (e) { return bad(e); }
}
export async function DELETE(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmcancel_' + u.uid, 30, 60);
    await cancelMessage(u.uid, z.string().max(200).regex(/^[\w-]+$/).parse(new URL(req.url).searchParams.get('id'))); return Response.json({ ok: true });
  } catch (e) { return bad(e); }
}
