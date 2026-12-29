import { z } from 'zod';
import { HttpError, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { enc } from '@/lib/apikey';
import { audit, notify } from '@/lib/audit';
import { catalog, host } from '@/lib/hosting/api';
import { hostingConfig, hostingRef } from '@/lib/hosting/config';
import { domainRef, orderRef, stopAutoRenew, wallet } from '@/lib/hosting/domains';
import { planRef } from '@/lib/hosting/mail';
import { hostingFail } from '@/lib/hosting/route';

export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await hostingConfig();
    const [orders, domains, mail] = await Promise.all([db.collection('hosting_orders').get(), db.collection('hosting_domains').get(), db.collection('hosting_mail').get()]);
    let connection = 'Aucun jeton enregistré', items: any[] = [], methods: any[] = [], mailOrders: any[] = [];
    if (c.tokenEnc) try {
      items = await catalog(true); methods = ((await host('GET', '/api/billing/v1/payment-methods')) ?? []).map((m: any) => ({ id: m.id, name: m.name, isDefault: !!m.is_default }));
      mailOrders = ((await host('GET', '/api/mail/v1/orders?per_page=100'))?.data ?? []).map((o: any) => ({ id: o.id, domain: o.domain, status: o.status }));
      connection = 'Connexion réussie';
    } catch (e) { connection = 'Connexion refusée : ' + ((e as any).detail || (e as Error).message); }
    const { tokenEnc, ...settings } = c, all = orders.docs.map(d => ({ id: d.id, ...(d.data() as any) })), used = new Set(mail.docs.map(d => d.data().mailOrderId));
    return Response.json({ settings, hasToken: !!tokenEnc, connection, methods,
      catalog: items.flatMap(i => (i.prices ?? []).filter((p: any) => p.currency === 'USD' && /mail/i.test(`${i.category} ${i.name}`)).map((p: any) => ({ itemId: p.id, name: p.name || i.name, cents: p.first_period_price, renewCents: p.price }))),
      stats: { domains: domains.docs.filter(d => d.data().status === 'active').length, plans: mail.docs.filter(d => d.data().status === 'active').length, margin: all.filter(o => o.money === 'charged').reduce((a, o) => a + (o.chargeUnits - o.costUnits), 0) },
      orders: all.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 100).map(o => ({ id: o.id, merchantId: o.merchantId, kind: o.kind, domain: o.domain, status: o.status, error: o.error ?? '', priceUnits: o.chargeUnits, costUnits: o.costUnits, createdAtMs: o.createdAtMs })),
      unlinked: mail.docs.filter(d => d.data().status === 'pending').map(d => ({ id: d.id, domain: d.data().domain })), freeMailOrders: mailOrders.filter(o => !used.has(o.id)) });
  } catch (e) { return hostingFail(e); }
}
const Body = z.object({ on: z.boolean(), authorized: z.boolean(), token: z.string().max(300), paymentMethodId: z.number().int().min(0), tlds: z.array(z.string().regex(/^[a-z]{2,24}(\.[a-z]{2,3})?$/)).min(1).max(20),
  marginBps: z.number().int().min(100).max(30000), minMarginUsd: z.number().min(0).max(100), vatBps: z.number().int().min(0).max(5000), plans: z.array(z.object({ itemId: z.string().max(120), label: z.string().trim().min(2).max(60) })).max(12),
  mailDns: z.string().max(3000), mailSettings: z.string().max(1500), notifyDays: z.array(z.number().int().min(0).max(90)).min(1).max(8) }).partial();
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { token, ...b } = Body.parse(await req.json()); const c = await hostingConfig();
    if (b.on && !(b.authorized ?? c.authorized)) throw new HttpError(400, 'authorization_required');
    await hostingRef().set({ ...b, ...(token ? { tokenEnc: enc(token.trim()) } : {}) }, { merge: true });
    await audit(u.uid, 'hosting.settings', { fields: Object.keys(b) });
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
/** Commandes à vérifier : valider (débit) ou rembourser ; rattacher une offre e-mail. */
export async function POST(req: Request) {
  try { const u = await requireAdmin(req);
    const b = z.object({ action: z.enum(['confirm', 'refund', 'link']), id: z.string().max(400), mailOrderId: z.string().max(100).optional() }).parse(await req.json());
    if (b.action === 'link') {
      const p = (await planRef(b.id).get()).data(); if (!p || p.status !== 'pending' || !b.mailOrderId) throw new HttpError(409, 'invalid_request');
      if ((await db.collection('hosting_mail').where('mailOrderId', '==', b.mailOrderId).get()).docs.length) throw new HttpError(409, 'invalid_request');
      await planRef(b.id).set({ mailOrderId: b.mailOrderId, status: 'setup' }, { merge: true }); await notify(p.merchantId, 'Offre e-mail prête', `${p.domain} : activez-la depuis votre tableau de bord.`);
    } else {
      const o = (await orderRef(b.id).get()).data(); if (!o || o.money !== 'reserved') throw new HttpError(409, 'invalid_request');
      const ok = b.action === 'confirm';
      await wallet.finish(b.id, orderRef(b.id), ok, { status: ok ? 'done' : 'failed' });
      if (o.kind === 'domain') { await domainRef(o.domain).set({ status: ok ? 'active' : 'failed' }, { merge: true }); if (ok) await stopAutoRenew(o.subscriptionId); }
      if (o.kind === 'mail' && !ok) await planRef(b.id).set({ status: 'failed' }, { merge: true });
      await notify(o.merchantId, ok ? 'Commande validée' : 'Commande remboursée', String(o.domain));
    }
    await audit(u.uid, 'hosting.' + b.action, { id: b.id });
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
