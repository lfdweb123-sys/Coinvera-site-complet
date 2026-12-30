import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { exConfig, exReady, startSession, view } from '@/lib/exchange/transak';
export async function GET(req: Request) {
  try { const u = await requireUser(req);
    const items = (await db.collection('exchange_orders').where('merchantId', '==', u.uid).get()).docs.filter(d => d.data().providerId).map(d => view(d.id, d.data())).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 50);
    return Response.json({ enabled: exReady(await exConfig()), items });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = z.object({ side: z.enum(['BUY', 'SELL']) }).parse(await req.json()); await rateLimit(`exs_${u.uid}`, 10, 600);
    return Response.json({ url: await startSession({ uid: u.uid, email: u.email }, b.side, ipOf(req)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
