import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { budpayReady, reloadlyReady, tvConfig } from '@/lib/tv/config';
import { bouquets, gifts, operators } from '@/lib/tv/catalog';
import { ProviderError, UnknownError } from '@/lib/tv/providers';
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit(`tvc_${u.uid}`, 60, 60);
    const q = new URL(req.url).searchParams, view = q.get('view'), country = q.get('country') ?? '';
    const c = await tvConfig(), enabled = reloadlyReady(c) || budpayReady(c);
    if (!enabled) return Response.json({ enabled, operators: [], gifts: [], bouquets: [] });
    if (view === 'bouquets') return Response.json({ enabled, bouquets: await bouquets(c, q.get('operator') ?? '') });
    if (!/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'invalid_country');
    if (view === 'gifts') return Response.json({ enabled, gifts: await gifts(c, country) });
    const [ops, cards] = await Promise.allSettled([operators(c, country), gifts(c, country)]);
    if (ops.status === 'rejected' && cards.status === 'rejected') throw new HttpError(502, 'tv_unavailable');
    return Response.json({ enabled, operators: ops.status === 'fulfilled' ? ops.value : [], gifts: cards.status === 'fulfilled' ? cards.value.filter(g => g.tv) : [] });
  } catch (e) { return fail(e instanceof ProviderError || e instanceof UnknownError ? new HttpError(502, 'tv_unavailable') : e); }
}
