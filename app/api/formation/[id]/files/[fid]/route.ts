import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { load } from '@/lib/formation/orders';
import { FileMeta, readFile } from '@/lib/formation/files';
export async function GET(req: Request, ctx: { params: Promise<{ id: string; fid: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`cfd_${u.uid}`, 60, 600); const { id, fid } = await ctx.params;
    const o = await load(u.uid, id), m = (o.files as FileMeta[]).find(x => x.id === fid); if (!m) throw new HttpError(404, 'not_found');
    return new Response(new Uint8Array(await readFile(o.id, m)), { headers: { 'Content-Type': m.mime, 'Content-Disposition': `attachment; filename="${m.name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) { return fail(e); }
}
