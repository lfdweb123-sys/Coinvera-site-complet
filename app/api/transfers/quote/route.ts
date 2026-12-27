import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { quote, quoteView, REQUEST } from '@/lib/scarab/transfers';
const Body = REQUEST.pick({ methodId: true, amount: true });
export async function POST(req: Request) {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden'); await rateLimit('trq_' + u.uid, 120, 3600);
    const b = Body.parse(await req.json()); return Response.json(quoteView(await quote(b.methodId, b.amount)));
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
