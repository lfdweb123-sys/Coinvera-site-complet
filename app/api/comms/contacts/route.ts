import { z } from 'zod';
import { fail, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { contactRef } from '@/lib/comms/sms';
import { cleanPhone, E164 } from '@/lib/comms/pricing';
const Body = z.object({ contacts: z.array(z.object({ name: z.string().trim().max(80), phone: z.string().max(24) })).min(1).max(500), optIn: z.boolean().default(false) });
export async function GET(req: Request) {
  try { const u = await requireUser(req); const s = await db.collection('comms_contacts').where('merchantId', '==', u.uid).limit(2000).get();
    return Response.json({ items: s.docs.map(d => { const c = d.data(); return { name: c.name ?? '', phone: c.phone, optIn: !!c.optIn, optOut: !!c.optOut }; }).sort((a, b) => (a.name || a.phone).localeCompare(b.name || b.phone)) });
  } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmcontact_' + u.uid, 30, 60); const b = Body.parse(await req.json());
    let added = 0; const batch = db.batch();
    for (const c of b.contacts) { const phone = cleanPhone(c.phone); if (!E164.test(phone)) continue;
      batch.set(contactRef(u.uid, phone), { merchantId: u.uid, phone, ...(c.name ? { name: c.name } : {}), ...(b.optIn ? { optIn: true, optInAtMs: Date.now() } : {}) }, { merge: true }); added++; }
    if (added) await batch.commit();
    return Response.json({ added, ignored: b.contacts.length - added });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function DELETE(req: Request) {
  try { const u = await requireUser(req); const phone = cleanPhone(new URL(req.url).searchParams.get('phone') ?? ''); if (!E164.test(phone)) return Response.json({ error: 'invalid_phone' }, { status: 400 });
    const ref = contactRef(u.uid, phone), c = (await ref.get()).data();
    if (c?.optOut) await ref.set({ merchantId: u.uid, phone, optOut: true }); else await ref.delete();   // une désinscription n'est jamais effacée
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
