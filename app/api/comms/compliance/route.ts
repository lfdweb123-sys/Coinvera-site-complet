import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { addDocument, createDossier, FILE_MAX, listDossiers, regulations, submitDossier } from '@/lib/comms/compliance';
import { settleDossier } from '@/lib/comms/numbers';
const bad = (e: unknown) => (e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const Values = z.record(z.string().max(80), z.string().max(300));
const id = z.string().max(200).regex(/^[\w-]+$/);
const New = z.object({ action: z.literal('create'), requestId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), country: z.string().regex(/^[A-Z]{2}$/), type: z.enum(['local', 'mobile', 'national', 'tollfree']), endUserType: z.enum(['individual', 'business']),
  address: z.object({ name: z.string().min(2).max(100), street: z.string().min(3).max(200), city: z.string().min(1).max(100), region: z.string().min(1).max(100), postalCode: z.string().min(2).max(20), country: z.string().regex(/^[A-Z]{2}$/) }), attributes: Values });
const Submit = z.object({ action: z.literal('submit'), id });
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmdoss_' + u.uid, 60, 60); const q = new URL(req.url).searchParams, country = (q.get('country') ?? '').toUpperCase(), type = q.get('type') ?? '';
    if (country) { if (!/^[A-Z]{2}$/.test(country) || !['local', 'mobile', 'national', 'tollfree'].includes(type)) throw new HttpError(400, 'invalid_request');
      return Response.json({ regulations: (await regulations(country, type)).map(({ sid: _s, name: _n, ...r }) => r), dossiers: (await listDossiers(u.uid)).filter(d => d.country === country && d.type === type) }); }
    const waiting = (await listDossiers(u.uid)).filter(d => d.status === 'pending').slice(0, 5);
    for (const d of waiting) await settleDossier(d.id).catch(() => {});   // la décision est relue à chaque visite, sans attendre le cron
    return Response.json({ dossiers: await listDossiers(u.uid) });
  } catch (e) { return bad(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmdossw_' + u.uid, 40, 3600);
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
      if (Number(req.headers.get('content-length') ?? 0) > FILE_MAX + 100_000) throw new HttpError(413, 'invalid_file');
      const f = await req.formData(), file = f.get('file');
      return Response.json(await addDocument(u.uid, id.parse(f.get('id')), z.string().max(120).parse(f.get('key')), z.string().max(80).parse(f.get('type')), Values.parse(JSON.parse(String(f.get('values') ?? '{}'))), file instanceof File ? file : null));
    }
    const body = await req.json();
    if (body?.action === 'submit') return Response.json(await submitDossier(u.uid, Submit.parse(body).id));
    const b = New.parse(body), m = (await db.doc(`merchants/${u.uid}`).get()).data();
    return Response.json(await createDossier(u.uid, b, String(m?.email ?? '')), { status: 201 });
  } catch (e) { return bad(e); }
}
