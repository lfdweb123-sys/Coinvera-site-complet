import { z } from 'zod';
import { HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { audit } from '@/lib/audit';
import { hostingConfig, hostingReady } from '@/lib/hosting/config';
import { activate, boxAction, buyPlan, details, logs, LOGS, offers, ownedPlan, planRef, renewPlan, verifyToken } from '@/lib/hosting/mail';
import { DOMAIN, ready } from '@/lib/hosting/domains';
import { sweepOrders } from '@/lib/hosting/follow';
import { hostingFail } from '@/lib/hosting/route';

export async function GET(req: Request) {
  try { const u = await requireUser(req), q = new URL(req.url).searchParams, c = await hostingConfig();
    const plan = q.get('plan');
    if (plan) { await rateLimit('mail_' + u.uid, 60, 60); await ready(); const p = await ownedPlan(u.uid, plan);
      const kind = LOGS.find(k => k === q.get('logs')); if (kind) return Response.json(await logs(p, kind, Math.max(1, Number(q.get('page')) || 1))); return Response.json({ domain: p.domain, settings: c.mailSettings, ...(await details(p)) }); }
    const verify = (q.get('verify') ?? '').toLowerCase(); if (verify) { if (!DOMAIN.test(verify)) throw new HttpError(400, 'invalid_domain'); return Response.json({ txt: verifyToken(u.uid, verify) }); }
    await sweepOrders(u.uid).catch(() => {});
    const [mine, domains] = await Promise.all([db.collection('hosting_mail').where('merchantId', '==', u.uid).get(), db.collection('hosting_domains').where('merchantId', '==', u.uid).get()]);
    const enabled = hostingReady(c);
    return Response.json({ enabled, offers: enabled ? await offers(c).catch(() => []) : [], domains: domains.docs.map(d => d.data()).filter(d => d.status === 'active').map(d => d.domain),
      plans: mine.docs.map(d => ({ id: d.id, ...d.data() as any })).filter(p => p.status !== 'failed').map(p => ({ id: p.id, domain: p.domain, label: p.label, status: p.status, expiresAt: p.expiresAt ?? null, autoRenew: !!p.autoRenew, verifyRecord: p.verifyRecord ?? '' })) });
  } catch (e) { return hostingFail(e); }
}
const Buy = z.object({ itemId: z.string().max(120), domain: z.string().max(253), requestId: z.string().regex(/^[\w-]{8,64}$/), maxUnits: z.number().int().positive(), autoRenew: z.boolean() });
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('mbuy_' + u.uid, 10, 3600); return Response.json(await buyPlan(u.uid, Buy.parse(await req.json())), { status: 201 }); } catch (e) { return hostingFail(e); }
}
const local = z.string().regex(/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/i), pwd = z.string().min(8).max(64), ref = z.string().min(1).max(100).regex(/^[\w.-]+$/);
const Act = z.discriminatedUnion('action', [
  z.object({ plan: ref, action: z.literal('activate') }), z.object({ plan: ref, action: z.literal('autoRenew'), on: z.boolean() }), z.object({ plan: ref, action: z.literal('renew'), maxUnits: z.number().int().positive().optional() }),
  z.object({ plan: ref, action: z.literal('create'), localPart: local, password: pwd }), z.object({ plan: ref, action: z.literal('password'), mailboxId: ref, password: pwd }), z.object({ plan: ref, action: z.literal('delete'), mailboxId: ref }),
  z.object({ plan: ref, action: z.literal('autoreply'), mailboxId: ref, subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(4000), displayName: z.string().max(100).optional(), startsAt: z.string().max(30).optional(), endsAt: z.string().max(30).optional() }),
  z.object({ plan: ref, action: z.literal('unautoreply'), id: ref }), z.object({ plan: ref, action: z.literal('catchall'), mailboxId: ref }), z.object({ plan: ref, action: z.literal('uncatchall'), id: ref }),
  z.object({ plan: ref, action: z.literal('catchallResend'), id: ref }), z.object({ plan: ref, action: z.literal('forwardResend'), id: ref }), z.object({ plan: ref, action: z.literal('keepCopy'), id: ref, on: z.boolean() }),
  z.object({ plan: ref, action: z.literal('alias'), mailboxId: ref, localPart: local }), z.object({ plan: ref, action: z.literal('unalias'), id: ref }),
  z.object({ plan: ref, action: z.literal('forward'), mailboxId: ref, destination: z.string().email().max(160), keepCopy: z.boolean() }), z.object({ plan: ref, action: z.literal('unforward'), id: ref }),
]);
export async function PATCH(req: Request) {
  try { const u = await requireUser(req); await rateLimit('mmanage_' + u.uid, 30, 60); const b = Act.parse(await req.json()); await ready();
    await audit(u.uid, 'mail.' + b.action, { plan: b.plan });   // aucun mot de passe ni contenu dans le journal
    if (b.action === 'activate') await activate(u.uid, b.plan);
    else if (b.action === 'autoRenew') { await ownedPlan(u.uid, b.plan, false); await planRef(b.plan).set({ autoRenew: b.on }, { merge: true }); }
    else if (b.action === 'renew') return Response.json(await renewPlan(u.uid, b.plan, b.maxUnits));
    else await boxAction(await ownedPlan(u.uid, b.plan), b);
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
