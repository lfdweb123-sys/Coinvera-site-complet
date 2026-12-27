import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { requirePasskeyConfirm } from '@/lib/passkey';
import { notify } from '@/lib/audit';
import { methodById, normalizePhone } from '@/lib/fiat/methods';
import { momoMethods } from '@/lib/momo/withdraw';
import { AUTO_THRESHOLDS } from '@/lib/momo/auto';
const Body = z.object({ enabled: z.boolean(), methodId: z.string().max(40), phone: z.string().trim().max(20), threshold: z.number().refine(n => AUTO_THRESHOLDS.includes(n)) });
export async function GET(req: Request) {
  try { const u = await requireUser(req); const s = (await db.doc(`merchant_settings/${u.uid}`).get()).data() ?? {};
    return Response.json({ enabled: !!s.momoAuto, methodId: s.momoMethodId ?? '', phone: s.momoPhone ?? '', threshold: s.momoThreshold ?? 50 });
  } catch (e) { return fail(e); }
}
export async function PUT(req: Request) {
  try { const u = await requireUser(req); if (!u.merchant.twoFactor) throw new HttpError(403, 'twofa_required'); await requirePasskeyConfirm(u); const b = Body.parse(await req.json());
    const before = (await db.doc(`merchant_settings/${u.uid}`).get()).data() ?? {};
    let methodId = '', phone = '';
    if (b.methodId || b.phone || b.enabled) {
      const m = momoMethods().find(x => x.id === b.methodId); if (!m) throw new HttpError(400, 'invalid_method');
      const pm = methodById(m.id); const p = pm ? normalizePhone(pm, b.phone) : null; if (!p) throw new HttpError(400, 'invalid_phone'); methodId = m.id; phone = p;
    }
    await db.doc(`merchant_settings/${u.uid}`).set({ momoAuto: b.enabled, momoMethodId: methodId, momoPhone: phone, momoThreshold: b.threshold, momoUpdatedAt: Date.now(), ...(b.enabled ? { autoPayout: false } : {}) }, { merge: true });
    if ((before.momoPhone ?? '') !== phone || (before.momoMethodId ?? '') !== methodId) await notify(u.uid, 'Numéro de retrait modifié', 'Votre numéro mobile money de retrait automatique a changé. Les retraits automatiques sont suspendus 24 h. Si ce n’est pas vous, changez votre mot de passe et contactez le support.');
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
