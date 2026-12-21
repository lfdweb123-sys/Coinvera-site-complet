import { z } from 'zod';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { confirmOtpPay } from '@/lib/caisse/pay';
// Code reçu par SMS (Coris, B-MO) saisi par le client : trois essais au plus par paiement.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const id = (await ctx.params).id; if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) throw new HttpError(404, 'not_found'); await rateLimit('cspotp_' + ipOf(req), 20, 600);
    const b = z.object({ payId: z.string().regex(/^[A-Za-z0-9]{10,40}$/), otp: z.string().max(10) }).parse(await req.json()); return Response.json(await confirmOtpPay(b.payId, b.otp, { targetId: id }));
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
