import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { tvConfig } from '@/lib/tv/config';
import { price } from '@/lib/tv/catalog';
import { buy, cleanSubscriber, SUBSCRIBER, validate, view } from '@/lib/tv/orders';
import { ProviderError, UnknownError } from '@/lib/tv/providers';
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e instanceof ProviderError || e instanceof UnknownError ? new HttpError(502, 'tv_unavailable') : e));
const Sel = { source: z.enum(['g', 'r', 'b']), id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), country: z.string().regex(/^[A-Z]{2}$/), amount: z.number().positive().max(10_000_000).optional(), code: z.string().max(60).optional() };
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('validate'), id: Sel.id, subscriber: z.string().max(30) }),
  z.object({ action: z.literal('quote'), ...Sel }),
  z.object({ action: z.literal('buy'), ...Sel, requestId: z.string().regex(/^[A-Za-z0-9-]{8,60}$/), maxUnits: z.number().int().positive(), subscriber: z.string().max(30).optional(), countryConfirmed: z.boolean().optional() }),
]);
export async function GET(req: Request) {
  try { const u = await requireUser(req); const page = Math.max(1, Number(new URL(req.url).searchParams.get('page')) || 1);
    const rows = (await db.collection('tv_orders').where('merchantId', '==', u.uid).get()).docs.map(d => ({ id: d.id, o: d.data() })).sort((a, b) => b.o.createdAtMs - a.o.createdAtMs);
    return Response.json({ total: rows.length, page, items: rows.slice((page - 1) * 20, page * 20).map(r => view(r.id, r.o)) });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json()); await rateLimit(`tvo_${u.uid}`, 20, 60);
    if (b.action === 'validate') { const s = cleanSubscriber(b.subscriber); if (!SUBSCRIBER.test(s)) throw new HttpError(400, 'tv_subscriber_invalid'); return Response.json({ name: await validate(await tvConfig(), b.id, s) }); }
    if (b.action === 'quote') {
      const q = await price(await tvConfig(), b), available = (await db.doc(`balances/${u.uid}`).get()).data()?.available ?? 0;
      return Response.json({ title: q.title, bouquet: q.bouquet, localAmount: q.localAmount, localCurrency: q.localCurrency, fxRate: q.fxRate, serviceUnits: q.baseUnits, providerFeeUnits: q.providerFeeUnits, feeUnits: q.feeUnits, priceUnits: q.priceUnits, netflix: q.netflix, availableUnits: available, remainingUnits: available - q.priceUnits });
    }
    return Response.json(await buy({ uid: u.uid, email: u.email }, b));
  } catch (e) { return bad(e); }
}
