import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { MAIL, deliver, htmlOf, recipients } from '@/lib/broadcast';
import { z } from 'zod';
export const maxDuration = 300;
// Envoi d'e-mails par l'administrateur. Aucun contenu ni destinataire n'est enregistré.
export async function POST(req: Request) {
  try { const u = await requireAdmin(req), i = MAIL.parse(await req.json()), html = htmlOf(i);
    if (i.preview) return Response.json({ html });
    await rateLimit('adminmail_' + u.uid, 20, 3600);
    if (i.mode === 'some' && !i.ids?.length) throw new HttpError(400, 'no_recipients');
    const list = await recipients(i, { email: String(u.merchant.email ?? ''), fullName: u.merchant.fullName }); if (!list.length) throw new HttpError(400, 'no_recipients');
    return Response.json({ total: list.length, ...(await deliver(list, i.subject, html)) }); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
