import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { requirePasskeyConfirm } from '@/lib/passkey';
import { toUnits } from '@/lib/money';
import { byMerchant } from '@/lib/serialize';
import { rateLimit } from '@/lib/ratelimit';
import { momoMethods, momoSettings, requestMomo } from '@/lib/momo/withdraw';
const Body = z.object({ methodId: z.string().max(40), phone: z.string().trim().min(6).max(20), amount: z.number().positive().max(1_000_000), requestId: z.string().regex(/^[0-9a-zA-Z-]{16,64}$/), minLocal: z.number().int().positive() });
export async function POST(req: Request) {
  try { const u = await requireUser(req); if (!u.merchant.twoFactor) throw new HttpError(403, 'twofa_required'); await requirePasskeyConfirm(u);   // retirer des fonds exige la double authentification
    await rateLimit('momo_' + u.uid, 10, 3600); const b = Body.parse(await req.json());
    const r = await requestMomo({ uid: u.uid }, { methodId: b.methodId, phone: b.phone, amountUnits: toUnits(b.amount.toFixed(2)), requestId: b.requestId, minLocal: b.minLocal });
    return Response.json(r, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function GET(req: Request) {
  try { const u = await requireUser(req); const s = await momoSettings(); const h = await byMerchant('momo_withdrawals', u.uid, req);
    const items = h.items.map((x: any) => ({ id: x.id, createdAt: x.createdAt, status: x.status, amountUnits: x.amountUnits, local: x.local, methodName: x.methodName, country: x.country, phone: x.phone, reason: x.reason ?? null }));
    return Response.json({ ...h, items, enabled: s.enabled, min: s.minUsd, max: s.maxUsd, methods: s.enabled ? momoMethods() : [] });
  } catch (e) { return fail(e); }
}
