import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { commsConfig, twilioReady } from '@/lib/comms/config';
import { ProviderError, twilio } from '@/lib/comms/providers';
import { waRef } from '@/lib/comms/whatsapp';
/** Compte du client s'il a relié son propre WhatsApp : ses modèles y sont créés. */
const account = async (uid: string) => { const d = (await waRef(uid).get()).data(); return d ? { sid: d.subSid as string, tokenEnc: d.subTokenEnc as string } : undefined; };
const Body = z.object({ name: z.string().regex(/^[a-z0-9_]{3,60}$/), language: z.enum(['fr', 'en', 'es', 'pt']), category: z.enum(['UTILITY', 'MARKETING']), body: z.string().trim().min(5).max(1024) });
export async function GET(req: Request) {
  try { const u = await requireUser(req); const c = await commsConfig(); const s = await db.collection('comms_templates').where('merchantId', '==', u.uid).get(); const acct = await account(u.uid);
    const items = await Promise.all(s.docs.map(async d => { const t = d.data(); let status = t.status, reason = t.reason ?? '';
      if (status === 'pending' && twilioReady(c)) { try { const a = (await twilio(c, t.account ? acct : undefined).approval(t.sid)).whatsapp; const st = String(a?.status ?? '').toLowerCase(); if (st === 'approved' || st === 'rejected') { status = st; reason = String(a?.rejection_reason ?? ''); await d.ref.set({ status, reason }, { merge: true }); } } catch { /* relu la prochaine fois */ } }
      return { id: d.id, name: t.name, language: t.language, body: t.body, status, reason }; }));
    return Response.json({ items });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmtpl_' + u.uid, 10, 3600); const b = Body.parse(await req.json()); const c = await commsConfig();
    if (!twilioReady(c)) throw new HttpError(503, 'whatsapp_unavailable');
    const acct = await account(u.uid), t = twilio(c, acct);
    try {
      const content = await t.createContent({ friendly_name: `${b.name}_${u.uid.slice(0, 6)}`, language: b.language, types: { 'twilio/text': { body: b.body } } });
      await t.submitTemplate(content.sid, { name: `${b.name}_${u.uid.slice(0, 6).toLowerCase()}`, category: b.category });
      await db.collection('comms_templates').add({ merchantId: u.uid, sid: content.sid, ...b, account: acct?.sid ?? '', status: 'pending', createdAtMs: Date.now() });
    } catch (e) { if (e instanceof ProviderError) throw new HttpError(409, 'template_refused'); throw e; }
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
