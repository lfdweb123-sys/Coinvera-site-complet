import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { commsConfig } from '@/lib/comms/config';
import { twilio } from '@/lib/comms/providers';
import { MEDIA_MAX, saveMedia } from '@/lib/comms/media';
import { waAccount } from '@/lib/comms/whatsapp';
/** Joindre un fichier à un message à envoyer. */
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmmedia_' + u.uid, 30, 3600);
    if (Number(req.headers.get('content-length') ?? 0) > MEDIA_MAX + 50_000) throw new HttpError(413, 'invalid_file');
    const file = (await req.formData()).get('file'); if (!(file instanceof File)) throw new HttpError(400, 'invalid_file');
    return Response.json({ url: await saveMedia(u.uid, file) }, { status: 201 });
  } catch (e) { return fail(e); }
}
/** Pièce reçue : relue chez le fournisseur avec nos identifiants, pour son seul propriétaire. */
export async function GET(req: Request) {
  try { const u = await requireUser(req); const q = new URL(req.url).searchParams, id = q.get('id') ?? '', i = Number(q.get('i') ?? 0);
    if (!/^[\w-]{1,200}$/.test(id)) throw new HttpError(400, 'invalid_request');
    const m = (await db.doc(`comms_messages/${id}`).get()).data(), part = m?.merchantId === u.uid ? m?.media?.[i] : undefined;
    if (!part) throw new HttpError(404, 'not_found');
    const num = (await db.collection('comms_numbers').where('number', '==', m!.to).get()).docs.map(d => d.data()).find(n => n.merchantId === u.uid);
    const sub = num?.waAccount && m!.channel === 'whatsapp' ? await waAccount(u.uid, num.waAccount) : undefined;
    const r = await twilio(await commsConfig(), sub).media(part.url); if (!r.ok) throw new HttpError(502, 'provider_unavailable');
    const ext = String(part.type).split('/')[1]?.replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin';
    return new Response(r.body, { headers: { 'Content-Type': String(part.type), 'Content-Disposition': `attachment; filename="piece-${i + 1}.${ext}"`, 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) { return fail(e); }
}
