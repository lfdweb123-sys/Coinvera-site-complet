import { z } from 'zod';
import { HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { audit } from '@/lib/audit';
import { hostingConfig, hostingReady } from '@/lib/hosting/config';
import { buyDomain, domainRef, manage, ownedDomain, ready, refresh, renewDomain, search } from '@/lib/hosting/domains';
import { hostingFail } from '@/lib/hosting/route';

export async function GET(req: Request) {
  try { const u = await requireUser(req), q = new URL(req.url).searchParams, c = await hostingConfig();
    const s = q.get('search');
    if (s !== null) { await rateLimit('dsearch_' + u.uid, 20, 60); const name = s.toLowerCase().split('.')[0];
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) throw new HttpError(400, 'invalid_domain');
      return Response.json({ results: await search(name, await ready()) }); }
    const one = q.get('domain');
    if (one) { await ready(); const d = await ownedDomain(u.uid, one); const info = await refresh(d.domain);
      return Response.json({ domain: d.domain, autoRenew: !!d.autoRenew, owner: d.owner, ...(info ?? { expiresAt: d.expiresAt, nameServers: d.nameServers ?? [] }) }); }
    const [mine, orders] = await Promise.all([db.collection('hosting_domains').where('merchantId', '==', u.uid).get(), db.collection('hosting_orders').where('merchantId', '==', u.uid).get()]);
    return Response.json({ enabled: hostingReady(c),
      domains: mine.docs.map(d => d.data()).filter(d => d.status !== 'failed').map(d => ({ domain: d.domain, status: d.status, expiresAt: d.expiresAt ?? null, autoRenew: !!d.autoRenew })).sort((a, b) => a.domain.localeCompare(b.domain)),
      orders: orders.docs.map(d => d.data()).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 50).map(o => ({ kind: o.kind, domain: o.domain, status: o.status, priceUnits: o.chargeUnits, createdAtMs: o.createdAtMs })) });
  } catch (e) { return hostingFail(e); }
}
const txt = z.string().trim().min(1).max(80);
const Buy = z.object({ domain: z.string().max(253), requestId: z.string().regex(/^[\w-]{8,64}$/), maxUnits: z.number().int().positive(), autoRenew: z.boolean(),
  owner: z.object({ firstName: txt, lastName: txt, email: z.string().email().max(120), dial: z.string().regex(/^\d{1,4}$/), phone: z.string().regex(/^\d{6,14}$/), address: z.string().trim().min(3).max(160), city: txt, state: txt, zip: z.string().trim().min(2).max(16), country: z.string().regex(/^[A-Z]{2}$/), organization: z.boolean() }) });
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dbuy_' + u.uid, 10, 3600); return Response.json(await buyDomain(u.uid, Buy.parse(await req.json())), { status: 201 }); } catch (e) { return hostingFail(e); }
}
const Patch = z.object({ domain: z.string().max(253), action: z.enum(['lock', 'privacy', 'nameservers', 'authCode', 'autoRenew', 'renew']), on: z.boolean().optional(), nameServers: z.array(z.string().regex(/^[a-z0-9.-]{4,253}$/i)).min(2).max(4).optional(), maxUnits: z.number().int().positive().optional() });
export async function PATCH(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dmanage_' + u.uid, 20, 60); const b = Patch.parse(await req.json()); await ready();
    const d = await ownedDomain(u.uid, b.domain); await audit(u.uid, 'domain.' + b.action, { domain: d.domain });
    if (b.action === 'lock') await manage.lock(d.domain, b.on === true);
    else if (b.action === 'privacy') await manage.privacy(d.domain, b.on === true);
    else if (b.action === 'nameservers') { if (!b.nameServers) throw new HttpError(400, 'invalid_request'); await manage.nameservers(d.domain, b.nameServers); }
    else if (b.action === 'authCode') { await rateLimit('dcode_' + u.uid, 5, 3600); return Response.json({ authCode: await manage.authCode(d.domain) }); }
    else if (b.action === 'autoRenew') await domainRef(d.domain).set({ autoRenew: b.on === true }, { merge: true });
    else return Response.json(await renewDomain(u.uid, d.domain, b.maxUnits));
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
