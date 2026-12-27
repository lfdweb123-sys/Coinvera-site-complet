import { fail, requireUser } from '@/lib/auth';
import { proofOf } from '@/lib/scarab/transfers';
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const u = await requireUser(req); const f = await proofOf(u.uid, (await ctx.params).id);
    return new Response(new Uint8Array(f.bytes), { headers: { 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) { return fail(e); }
}
