import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { formId } from '@/lib/formation/forms';
import { FILE_MAX } from '@/lib/formation/files';
import { DossierSchema } from '@/lib/formation/schema';
import { cancel, load, message, pay, quote, removeFile, resubmit, save, upload, view } from '@/lib/formation/orders';
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), data: DossierSchema }), z.object({ action: z.literal('quote') }),
  z.object({ action: z.literal('pay'), maxUnits: z.number().int().positive(), termsAccepted: z.boolean() }),
  z.object({ action: z.literal('cancel') }), z.object({ action: z.literal('resubmit') }),
  z.object({ action: z.literal('message'), text: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal('removeFile'), fileId: z.string().max(40) }),
]);
const bad = (e: unknown) => (e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const noStore = { headers: { 'Cache-Control': 'no-store' } };
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`cfg_${u.uid}`, 90, 60); const o = await load(u.uid, (await ctx.params).id), form = formId(o.formId)!;
    return Response.json({ order: view(o), form }, noStore);
  } catch (e) { return bad(e); }
}
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); const { id } = await ctx.params;
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      await rateLimit(`cfu_${u.uid}`, 60, 3600);
      if (Number(req.headers.get('content-length') ?? 0) > FILE_MAX + 100_000) throw new HttpError(413, 'formation_file_size');
      const data = await req.formData(), file = data.get('file'), slot = z.string().max(60).parse(data.get('slot'));
      if (!(file instanceof File)) throw new HttpError(400, 'invalid_request');
      return Response.json(await upload(u.uid, id, slot, file.name, Buffer.from(await file.arrayBuffer())), noStore);
    }
    const b = Body.parse(await req.json()); await rateLimit(`cfa_${u.uid}`, b.action === 'save' ? 120 : 30, 600);
    const out = b.action === 'save' ? await save(u.uid, id, b.data) : b.action === 'quote' ? await quote(u.uid, id) : b.action === 'pay' ? await pay(u.uid, id, b)
      : b.action === 'cancel' ? await cancel(u.uid, id) : b.action === 'resubmit' ? await resubmit(u.uid, id) : b.action === 'message' ? await message(u.uid, id, b.text) : await removeFile(u.uid, id, b.fileId);
    return Response.json(out, noStore);
  } catch (e) { return bad(e); }
}
