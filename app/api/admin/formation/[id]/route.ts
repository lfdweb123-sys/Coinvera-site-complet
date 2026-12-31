import { z } from 'zod';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { audit, merchantLabel } from '@/lib/audit';
import { formId, docSlots, shown } from '@/lib/formation/forms';
import { FILE_MAX, FileMeta, readFile } from '@/lib/formation/files';
import { load, message, refund, setStatus, upload, view } from '@/lib/formation/orders';
import { NEXT, STATUS } from '@/lib/formation/status';
const bad = (e: unknown) => (e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const attach = (name: string, type: string) => ({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
const answer = (x: { options?: [string, string][] }, v: string) => x.options?.find(o => o[0] === v)?.[1] ?? v;
/** Récapitulatif en texte du dossier, à transmettre au prestataire avec les pièces. */
function recap(o: any) {
  const v = view(o, true), form = formId(o.formId)!, lines = [`Dossier ${o.id}`, `${form.countryName} - ${form.title}`, `Statut : ${STATUS[v.status]?.[1] ?? v.status}`, `Formulaire du ${v.formVersion}`, '', 'ENTREPRISE'];
  for (const x of form.company) if (shown(x, v.data.company) && v.data.company[x.key]) lines.push(`${x.label} : ${answer(x, v.data.company[x.key])}`);
  v.data.people.forEach((p, i) => {
    lines.push('', `PERSONNE ${i + 1} (${[p.director && form.directorLabel, p.shareholder && `${form.shareholderLabel} ${p.percent} %`, p.kind === 'company' && 'société'].filter(Boolean).join(', ')})`);
    for (const x of p.kind === 'company' ? form.corporate : form.person) if (p.data[x.key]) lines.push(`${x.label} : ${answer(x, p.data[x.key])}`);
  });
  lines.push('', 'PIÈCES');
  for (const s of docSlots(form, v.data)) { const m = v.files.filter(f => f.key === s.key); lines.push(`${s.label} : ${m.length ? m.map(f => f.name).join(', ') : 'non fourni'}`); }
  return lines.join('\n');
}
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const a = await requireAdmin(req); const o = await load(null, (await ctx.params).id), q = new URL(req.url).searchParams;
    if (q.get('file')) { const m = (o.files as FileMeta[]).find(x => x.id === q.get('file')); if (!m) throw new HttpError(404, 'not_found');
      await audit(a.uid, 'formation.download', { id: o.id, file: m.id });
      return new Response(new Uint8Array(await readFile(o.id, m)), { headers: attach(m.name, m.mime) }); }
    if (q.get('recap')) { await audit(a.uid, 'formation.recap', { id: o.id }); return new Response(recap(o), { headers: attach('dossier.txt', 'text/plain; charset=utf-8') }); }
    const form = formId(o.formId)!;
    const providers = (await db.collection('formation_providers').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(p => p.active && p.forms.includes(form.id));
    return Response.json({ order: view(o, true), form, user: await merchantLabel(o.merchantId), providers, next: NEXT[o.status] ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return bad(e); }
}
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status'), to: z.string().max(30), note: z.string().max(500).optional(), providerId: z.string().max(30).optional(), providerRef: z.string().max(100).optional(), refundUnits: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('refund'), refundUnits: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('message'), text: z.string().trim().min(1).max(2000) }),
]);
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const a = await requireAdmin(req); const { id } = await ctx.params;
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      if (Number(req.headers.get('content-length') ?? 0) > FILE_MAX + 100_000) throw new HttpError(413, 'formation_file_size');
      const file = (await req.formData()).get('file'); if (!(file instanceof File)) throw new HttpError(400, 'invalid_request');
      await audit(a.uid, 'formation.document', { id });
      return Response.json(await upload(null, id, 'final', file.name, Buffer.from(await file.arrayBuffer())));
    }
    const b = Body.parse(await req.json());
    if (b.action === 'status') await setStatus(id, b.to, b);
    else if (b.action === 'refund') await refund(id, b.refundUnits);
    else await message(null, id, b.text, a.uid);
    const { action, ...details } = b;
    await audit(a.uid, 'formation.' + action, { id, ...(action === 'message' ? {} : details) });
    return Response.json({ ok: true });
  } catch (e) { return bad(e); }
}
