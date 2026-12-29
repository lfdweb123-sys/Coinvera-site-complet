import { z } from 'zod';
import { HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { audit } from '@/lib/audit';
import { hostingConfig, hostingReady } from '@/lib/hosting/config';
import { buyDomain, domainRef, manage, ownedDomain, ready, refresh, renewDomain, search, suggestions } from '@/lib/hosting/domains';
import { sweepOrders } from '@/lib/hosting/follow';
import { transferCode, transferDomain, transferQuote } from '@/lib/hosting/transfer';
import { hostingFail } from '@/lib/hosting/route';

export async function GET(req: Request) {
  try { const u = await requireUser(req), q = new URL(req.url).searchParams, c = await hostingConfig();
    const s = q.get('search');
    if (s !== null) { await rateLimit('dsearch_' + u.uid, 20, 60); const name = s.toLowerCase().split('.')[0];
      if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) throw new HttpError(400, 'invalid_domain');
      const typed = s.toLowerCase().split('.').slice(1).join('.'), tld = /^[a-z]{2,24}(\.[a-z]{2,3})?$/.test(typed) ? typed : '';
      const results = await search(name, await ready(), tld);
      const alternatives = results.some(r => r.available) ? [] : await suggestions(`${name}.${tld || 'com'}`).catch(() => []);
      return Response.json({ results, alternatives }); }
    const transfer = q.get('transfer'); if (transfer) { await rateLimit('dsearch_' + u.uid, 20, 60); return Response.json(await transferQuote(transfer)); }
    const one = q.get('domain');
    if (one) { await ready(); const d = await ownedDomain(u.uid, one); const info = await refresh(d.domain);
      const [forwarding, snapshots] = await Promise.all([manage.forwarding(d.domain).catch(() => null), manage.snapshots(d.domain).catch(() => [])]);
      return Response.json({ domain: d.domain, autoRenew: !!d.autoRenew, owner: d.owner, forwarding, snapshots, ...(info ?? { expiresAt: d.expiresAt, nameServers: d.nameServers ?? [] }) }); }
    await sweepOrders(u.uid).catch(() => {});   // les commandes en attente avancent aussi à chaque visite
    const [mine, orders] = await Promise.all([db.collection('hosting_domains').where('merchantId', '==', u.uid).get(), db.collection('hosting_orders').where('merchantId', '==', u.uid).get()]);
    return Response.json({ enabled: hostingReady(c),
      domains: mine.docs.map(d => d.data()).filter(d => d.status !== 'failed').map(d => ({ domain: d.domain, status: d.status, expiresAt: d.expiresAt ?? null, autoRenew: !!d.autoRenew, needsCode: orders.docs.some(o => o.id === d.orderId && !!o.data().needsCode) })).sort((a, b) => a.domain.localeCompare(b.domain)),
      orders: orders.docs.map(d => d.data()).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 50).map(o => ({ kind: o.kind, domain: o.domain, status: o.status, priceUnits: o.chargeUnits, createdAtMs: o.createdAtMs })) });
  } catch (e) { return hostingFail(e); }
}
const txt = z.string().trim().min(1).max(80);
const Owner = z.object({ firstName: txt, lastName: txt, email: z.string().email().max(120), dial: z.string().regex(/^\d{1,4}$/), phone: z.string().regex(/^\d{6,14}$/), address: z.string().trim().min(3).max(160), city: txt, state: txt, zip: z.string().trim().min(2).max(16), country: z.string().regex(/^[A-Z]{2}$/), organization: z.boolean() });
const Transfer = z.object({ transfer: z.literal(true), domain: z.string().max(253), code: z.string().trim().min(3).max(100), requestId: z.string().regex(/^[\w-]{8,64}$/), maxUnits: z.number().int().positive(), autoRenew: z.boolean(), owner: Owner });
const Buy = z.object({ years: z.number().int().min(1).max(10).optional(), domain: z.string().max(253), requestId: z.string().regex(/^[\w-]{8,64}$/), maxUnits: z.number().int().positive(), autoRenew: z.boolean(),
  owner: Owner });
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dbuy_' + u.uid, 10, 3600); const body = await req.json();
    return Response.json(body?.transfer ? await transferDomain(u.uid, Transfer.parse(body)) : await buyDomain(u.uid, Buy.parse(body)), { status: 201 }); } catch (e) { return hostingFail(e); }
}
const Patch = z.object({ domain: z.string().max(253), action: z.enum(['lock', 'privacy', 'nameservers', 'authCode', 'autoRenew', 'renew', 'forward', 'unforward', 'moveOut', 'owner', 'restore', 'code']), url: z.string().url().max(500).startsWith('http').optional(), redirect: z.enum(['301', '302']).optional(), email: z.string().email().max(160).optional(), owner: Owner.optional(), snapshot: z.number().int().positive().optional(), code: z.string().trim().min(3).max(100).optional(), on: z.boolean().optional(), nameServers: z.array(z.string().regex(/^[a-z0-9.-]{4,253}$/i)).min(2).max(4).optional(), maxUnits: z.number().int().positive().optional() });
export async function PATCH(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dmanage_' + u.uid, 20, 60); const b = Patch.parse(await req.json()); await ready();
    if (b.action === 'code') { if (!b.code) throw new HttpError(400, 'invalid_request'); await transferCode(u.uid, b.domain, b.code); return Response.json({ ok: true }); }
    const d = await ownedDomain(u.uid, b.domain); await audit(u.uid, 'domain.' + b.action, { domain: d.domain });
    if (b.action === 'lock') await manage.lock(d.domain, b.on === true);
    else if (b.action === 'privacy') await manage.privacy(d.domain, b.on === true);
    else if (b.action === 'nameservers') { if (!b.nameServers) throw new HttpError(400, 'invalid_request'); await manage.nameservers(d.domain, b.nameServers); }
    else if (b.action === 'authCode') { await rateLimit('dcode_' + u.uid, 5, 3600); return Response.json({ authCode: await manage.authCode(d.domain) }); }
    else if (b.action === 'forward') { if (!b.url) throw new HttpError(400, 'invalid_request'); await manage.forward(d.domain, b.url, b.redirect ?? '301', !!(await manage.forwarding(d.domain))); }
    else if (b.action === 'unforward') await manage.unforward(d.domain);
    else if (b.action === 'moveOut') { if (!b.email) throw new HttpError(400, 'invalid_request'); await manage.moveOut(d.domain, b.email); }
    else if (b.action === 'owner') { if (!b.owner) throw new HttpError(400, 'invalid_request'); await manage.changeOwner(d.domain, b.owner); await domainRef(d.domain).set({ owner: b.owner }, { merge: true }); }
    else if (b.action === 'restore') { if (!b.snapshot) throw new HttpError(400, 'invalid_request'); await manage.restore(d.domain, b.snapshot); }
    else if (b.action === 'autoRenew') await domainRef(d.domain).set({ autoRenew: b.on === true }, { merge: true });
    else return Response.json(await renewDomain(u.uid, d.domain, b.maxUnits));
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
