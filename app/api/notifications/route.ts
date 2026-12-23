import { fail, requireUser } from '@/lib/auth';
import { byMerchant } from '@/lib/serialize';
import { lastCodeAt, revealNotification } from '@/lib/card-code';
export async function GET(req: Request) {
  try { const u = await requireUser(req); if (new URL(req.url).searchParams.has('ping')) return Response.json({ codeAt: await lastCodeAt(u.uid) });
    const list = await byMerchant('notifications', u.uid, req);
    return Response.json({ ...list, items: list.items.map(n => revealNotification(n)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
