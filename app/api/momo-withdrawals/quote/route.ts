import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { fromUnits, toUnits } from '@/lib/money';
import { quoteMomo } from '@/lib/momo/withdraw';
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('momoq_' + u.uid, 120, 3600); const q = new URL(req.url).searchParams; const a = q.get('amount') ?? '';
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(a)) throw new HttpError(400, 'invalid_request');
    const r = await quoteMomo(q.get('method') ?? '', toUnits(a));
    return Response.json({ local: r.local, feeUsd: fromUnits(r.feeUnits) });
  } catch (e) { return fail(e); }
}
