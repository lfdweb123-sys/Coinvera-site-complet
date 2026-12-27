import { fail, HttpError, requireUser } from '@/lib/auth';
import { transferSettings } from '@/lib/scarab/transfer-settings';
import { banksOf } from '@/lib/scarab/transfers';
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden');
    if (!(await transferSettings()).enabled) throw new HttpError(503, 'transfer_disabled');
    const id = Number((await ctx.params).id); if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'transfer_method_unavailable');
    return Response.json({ banks: await banksOf(id) });
  } catch (e) { return fail(e); }
}
