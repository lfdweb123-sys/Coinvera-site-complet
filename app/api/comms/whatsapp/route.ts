import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { commsConfig } from '@/lib/comms/config';
import { connectWhatsapp, listSenders, removeWhatsapp, signupReady, verifyWhatsapp } from '@/lib/comms/whatsapp';
const bad = (e: unknown) => (e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const id = z.string().max(200).regex(/^[\w-]+$/);
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('connect'), wabaId: z.string().max(30), number: z.string().max(24), name: z.string().trim().min(3).max(100) }),
  z.object({ action: z.literal('verify'), id, code: z.string().max(10) }),
  z.object({ action: z.literal('remove'), id }),
]);
export async function GET(req: Request) {
  try { const u = await requireUser(req); const c = await commsConfig();
    return Response.json({ signup: signupReady(c) ? { appId: c.waAppId, configId: c.waConfigId, solutionId: c.waSolutionId } : null, senders: await listSenders(u.uid) });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmwa_' + u.uid, 20, 3600); const b = Body.parse(await req.json());
    if (b.action === 'connect') return Response.json(await connectWhatsapp(u.uid, b), { status: 201 });
    if (b.action === 'verify') return Response.json(await verifyWhatsapp(u.uid, b.id, b.code));
    await removeWhatsapp(u.uid, b.id); return Response.json({ ok: true });
  } catch (e) { return bad(e); }
}
