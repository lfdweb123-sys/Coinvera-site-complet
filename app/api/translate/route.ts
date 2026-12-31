import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { E164 } from '@/lib/comms/pricing';
import { minutePrice, ready, sellablePlans, translateConfig } from '@/lib/calls/config';
import { LANGUAGES } from '@/lib/calls/languages';
import { buyPlan, createSession, join, listMine, packSeconds, quote, view } from '@/lib/calls/sessions';
const requestId = z.string().regex(/^[A-Za-z0-9-]{8,60}$/), phone = z.string().max(30);
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('quote'), mode: z.enum(['app', 'phone']), myPhone: phone.optional(), peerPhone: phone.optional() }),
  z.object({ action: z.literal('create'), requestId, mode: z.enum(['app', 'phone']), myLang: z.string().max(5), peerLang: z.string().max(5), maxMinutes: z.number().int(), history: z.boolean(), consent: z.boolean(), maxPerMinuteUnits: z.number().int().positive(), myPhone: phone.optional(), peerPhone: phone.optional() }),
  z.object({ action: z.literal('join'), code: z.string().regex(/^[\w-]{10,40}$/), consent: z.boolean(), history: z.boolean() }),
  z.object({ action: z.literal('plan'), planId: z.string().max(30), requestId, maxUnits: z.number().int().positive() }),
]);
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit(`trl_${u.uid}`, 60, 60); const c = await translateConfig();
    const sessions = (await listMine(u.uid)).slice(0, 50).map(s => view(s, u.uid));
    return Response.json({ on: ready(c), phoneOn: ready(c) && c.phoneOn && E164.test(c.callerId), languages: LANGUAGES.map(l => [l.code, l.name]), minuteUnits: ready(c) ? minutePrice(c).sell : 0,
      plans: ready(c) ? sellablePlans(c).map(p => ({ id: p.id, name: p.name, minutes: p.minutes, days: p.days, priceUnits: Math.round(p.priceUsd * 1e6) })) : [], pack: await packSeconds(u.uid), sessions });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json());
    await rateLimit(`tra_${b.action}_${u.uid}`, b.action === 'create' ? 10 : 30, 600);
    if (b.action === 'quote') return Response.json(await quote(u.uid, b.mode, b.myPhone, b.peerPhone));
    if (b.action === 'create') return Response.json(await createSession(u.uid, b), { status: 201 });
    if (b.action === 'join') return Response.json(await join(u.uid, b.code, b));
    return Response.json(await buyPlan(u.uid, b.planId, b.requestId, b.maxUnits));
  } catch (e) { return e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
