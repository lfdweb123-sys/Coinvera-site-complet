import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { ipReady, subsConfig, vpnReady } from '@/lib/subs/config';
import { ipOffers, ipPrice, VPN_MONTHS, vpnPrice } from '@/lib/subs/catalog';
import { buy, view } from '@/lib/subs/orders';
import { ProviderError, UnknownError } from '@/lib/subs/providers';
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e instanceof ProviderError || e instanceof UnknownError ? new HttpError(502, 'subs_unavailable') : e));
const num = z.number().int().positive();
const base = { requestId: z.string().regex(/^[A-Za-z0-9-]{8,60}$/), maxUnits: num, termsAccepted: z.boolean() };
const Body = z.union([
  z.object({ action: z.literal('quote'), kind: z.literal('ip'), productId: num, planId: num, locationId: num }),
  z.object({ action: z.literal('buy'), kind: z.literal('vpn'), months: num, ...base }),
  z.object({ action: z.literal('buy'), kind: z.literal('ip'), productId: num, planId: num, locationId: num, answers: z.record(z.string().max(12), z.string().max(200)), ...base }),
]);
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit(`subc_${u.uid}`, 60, 60); const v = new URL(req.url).searchParams.get('view');
    const c = await subsConfig(), available = (await db.doc(`balances/${u.uid}`).get()).data()?.available ?? 0;
    if (v === 'vpn') return Response.json({ enabled: vpnReady(c), availableUnits: available, plans: vpnReady(c) ? VPN_MONTHS.map(months => ({ months, priceUnits: vpnPrice(c, months).priceUnits })) : [], features: c.vpnFeatures.split('\n').map(x => x.trim()).filter(Boolean) });
    if (v === 'ip') return Response.json({ enabled: ipReady(c), availableUnits: available, offers: await ipOffers(c) });
    const rows = (await db.collection('subscriptions').where('merchantId', '==', u.uid).get()).docs.map(d => view(d.id, d.data())).sort((a, b) => b.createdAtMs - a.createdAtMs);
    return Response.json({ items: rows });
  } catch (e) { return bad(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json()); await rateLimit(`subo_${u.uid}`, 15, 60);
    if (b.action === 'quote') return Response.json({ priceUnits: (await ipPrice(await subsConfig(), b)).priceUnits });
    return Response.json(await buy(u.uid, b));
  } catch (e) { return bad(e); }
}
