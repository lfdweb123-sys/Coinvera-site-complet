import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { requirePasskeyConfirm } from '@/lib/passkey';
import { rateLimit } from '@/lib/ratelimit';
import { warn } from '@/lib/log';
import { transferSettings } from '@/lib/scarab/transfer-settings';
import { createTransfer, methods, myTransfers, REASONS, REQUEST } from '@/lib/scarab/transfers';
export async function GET(req: Request) {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden');
    const enabled = (await transferSettings()).enabled; let list: unknown[] = [], unavailable = false;
    if (enabled) try { list = await methods(); } catch (e) { unavailable = true; warn('transfer.methods_failed', { message: (e as Error).message }); }
    return Response.json({ enabled, unavailable, methods: list, reasons: REASONS, twoFactor: !!u.merchant.twoFactor, transfers: await myTransfers(u.uid) });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden');
    if (!u.merchant.twoFactor) throw new HttpError(403, 'twofa_required'); await requirePasskeyConfirm(u);   // envoyer des fonds exige la double authentification
    await rateLimit('tr_' + u.uid, 10, 3600);
    const id = await createTransfer(u.uid, REQUEST.parse(await req.json()));
    return Response.json({ id }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
