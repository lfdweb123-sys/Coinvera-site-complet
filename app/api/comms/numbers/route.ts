import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { buyNumber, numberCountries, releaseNumber, renew, searchNumbers, setAutoRenew, NumType } from '@/lib/comms/numbers';
const Buy = z.object({ country: z.string().regex(/^[A-Z]{2}$/), type: z.enum(['local', 'mobile', 'national', 'tollfree']), key: z.string().max(40), requestId: z.string().max(64), maxUnits: z.number().int().positive(), autoRenew: z.boolean(), dossierId: z.string().max(200).regex(/^[\w-]+$/).optional(), substitute: z.boolean().optional(),
  registration: z.object({ business_name: z.string().min(2).max(100), business_address: z.string().min(3).max(200), suburb: z.string().min(1).max(100), postcode: z.string().min(2).max(12), state: z.string().min(2).max(50), contact_name: z.string().min(2).max(100), contact_number: z.string().min(7).max(20), country: z.string().max(60), use_case: z.string().min(3).max(200) }).optional() });
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmsearch_' + u.uid, 30, 60); const q = new URL(req.url).searchParams;
    if (q.get('countries')) return Response.json({ countries: await numberCountries().catch(() => []) });
    const contains = (q.get('contains') ?? '').replace(/[^0-9A-Za-z*]/g, '').slice(0, 16), areaCode = (q.get('areaCode') ?? '').replace(/\D/g, '').slice(0, 6);
    const offers = await searchNumbers((q.get('country') ?? '').toUpperCase(), (q.get('type') ?? 'local') as NumType, { contains, areaCode });
    return Response.json({ offers: offers.map(({ key, number, country, type, locality, sms, mms, inbound, needs, setupUnits, monthlyUnits }) => ({ key, number, country, type, locality, sms, mms, inbound, needs, setupUnits, monthlyUnits })) });   // ni fournisseur ni coût
  } catch (e) { return bad(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmbuy_' + u.uid, 10, 3600); return Response.json(await buyNumber(u.uid, Buy.parse(await req.json())), { status: 201 }); } catch (e) { return bad(e); }
}
export async function PATCH(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmnum_' + u.uid, 30, 60); const b = z.object({ id: z.string().max(200).regex(/^[\w-]+$/), action: z.enum(['autoRenew', 'renew', 'release']), on: z.boolean().optional() }).parse(await req.json());
    if (b.action === 'autoRenew') await setAutoRenew(u.uid, b.id, b.on === true);
    else if (b.action === 'release') await releaseNumber(u.uid, b.id);
    else if (!(await renew(u.uid, b.id))) return Response.json({ error: 'insufficient_balance' }, { status: 409 });
    return Response.json({ ok: true });
  } catch (e) { return bad(e); }
}
