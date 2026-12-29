import { z } from 'zod';
import { HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { audit } from '@/lib/audit';
import { HostError } from '@/lib/hosting/api';
import { hostingConfig } from '@/lib/hosting/config';
import { ownedDomain, ready, removeRecord, setRecords, TYPES, zone, mailRecords } from '@/lib/hosting/domains';
import { hostingFail } from '@/lib/hosting/route';
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dnsr_' + u.uid, 30, 60); await ready(); const d = await ownedDomain(u.uid, new URL(req.url).searchParams.get('domain') ?? '');
    const records = await zone(d.domain), wanted = mailRecords((await hostingConfig()).mailDns);
    return Response.json({ records, mail: wanted.map(w => ({ ...w, present: records.some(r => r.type === w.type && r.name === w.name && r.content === w.content), conflict: records.some(r => r.type === w.type && r.name === w.name && r.content !== w.content) })) });
  } catch (e) { return hostingFail(e); }
}
const Body = z.object({ domain: z.string().max(253), action: z.enum(['add', 'delete', 'mail']), type: z.string().max(5).optional(), name: z.string().regex(/^(@|\*|[a-z0-9_*.-]{1,200})$/i).optional(), content: z.string().min(1).max(2000).optional(), ttl: z.number().int().min(60).max(86400).default(3600) });
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('dnsw_' + u.uid, 20, 60); const b = Body.parse(await req.json()); await ready(); const d = await ownedDomain(u.uid, b.domain);
    try {
      if (b.action === 'mail') { const recs = mailRecords((await hostingConfig()).mailDns); if (!recs.length) throw new HttpError(409, 'hosting_unavailable'); await setRecords(u.uid, d.domain, recs, true); }
      else { if (!b.type || !TYPES.includes(b.type) || !b.name || !b.content) throw new HttpError(400, 'invalid_request');
        if (b.action === 'add') await setRecords(u.uid, d.domain, [{ type: b.type, name: b.name, content: b.content, ttl: b.ttl }], false);
        else await removeRecord(u.uid, d.domain, { type: b.type, name: b.name, content: b.content }); }
    } catch (e) { if (e instanceof HostError) throw new HttpError(409, 'dns_refused'); throw e; }
    await audit(u.uid, 'domain.dns_' + b.action, { domain: d.domain });
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
