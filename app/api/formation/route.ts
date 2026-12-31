import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { formationConfig, priceEur } from '@/lib/formation/config';
import { FORMS } from '@/lib/formation/forms';
import { create, listMine, view } from '@/lib/formation/orders';
const Body = z.object({ formId: z.string().max(20), requestId: z.string().regex(/^[A-Za-z0-9-]{8,60}$/) });
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit(`cfl_${u.uid}`, 60, 60); const c = await formationConfig();
    const offers = FORMS.flatMap(f => { const p = priceEur(c, f.id); return p ? [{ id: f.id, country: f.country, countryName: f.countryName, title: f.title, totalEur: p.totalEur, delay: p.delay, eligibility: f.eligibility, info: f.info, sources: f.sources }] : []; });
    const orders = (await listMine(u.uid)).map(o => { const v = view(o); return { id: v.id, country: v.country, title: v.title, name: v.name, status: v.status, totalEur: v.totalEur, createdAtMs: v.createdAtMs }; });
    return Response.json({ offers, orders });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); const b = Body.parse(await req.json()); await rateLimit(`cfc_${u.uid}`, 10, 3600);
    return Response.json(await create(u.uid, b.formId, b.requestId), { status: 201 });
  } catch (e) { return e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
