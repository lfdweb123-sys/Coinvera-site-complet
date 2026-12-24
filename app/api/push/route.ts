import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { dropDevice, isFid, saveDevice, signOutDevice } from '@/lib/push';
import { rateLimit } from '@/lib/ratelimit';
const S = z.object({ fid: z.string().refine(isFid) });
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('push_' + u.uid, 60, 3600); await saveDevice(u.uid, 'main', S.parse(await req.json()).fid); return Response.json({ ok: true }); } catch (e) { return bad(e); }
}
export async function PATCH(req: Request) {
  try { const u = await requireUser(req); await signOutDevice(u.uid, S.parse(await req.json()).fid); return Response.json({ ok: true }); } catch (e) { return bad(e); }
}
export async function DELETE(req: Request) {
  try { const u = await requireUser(req); await dropDevice(u.uid, S.parse(await req.json()).fid); return Response.json({ ok: true }); } catch (e) { return bad(e); }
}
