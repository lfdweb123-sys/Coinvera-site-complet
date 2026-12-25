import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { MAIL, deliver, htmlOf, recipients, pushAnnouncement } from '@/lib/broadcast';
import { z } from 'zod';
export const maxDuration = 300;
// Envoi d'e-mails par l'administrateur. Aucun contenu ni destinataire n'est enregistré.
export async function POST(req: Request) {
  try { const u = await requireAdmin(req), i = MAIL.parse(await req.json()), html = htmlOf(i);
    if (i.preview) return Response.json({ html });
    await rateLimit('adminmail_' + u.uid, 20, 3600);
    if ((i.mode === 'some' && !i.ids?.length) || (i.mode === 'custom' && !i.emails?.length)) throw new HttpError(400, 'no_recipients');
    const list = await recipients(i); if (!list.length) throw new HttpError(400, 'no_recipients');
    const sent = await deliver(list, i.subject, html); await pushAnnouncement(list, i.title, i.message, i.buttonUrl);
    return Response.json({ total: list.length, ...sent }); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
