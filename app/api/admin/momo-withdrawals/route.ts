import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { feexConfigured } from '@/lib/fiat/feexpay';
import { fromUnits } from '@/lib/money';
import { checkMomo, finishMomo, momoSettings, sendMomo } from '@/lib/momo/withdraw';
import { MOMO_LIMITS, sanitizeMomo } from '@/lib/momo/quote';
// Administration des retraits mobile money : réglages (manuel ou automatique, frais) et décisions.
export async function GET(req: Request) {
  try { await requireAdmin(req); const s = await db.collection('momo_withdrawals').orderBy('createdAt', 'desc').limit(200).get();
    const items = s.docs.map(d => { const x = d.data(); return { id: d.id, merchantId: x.merchantId, status: x.status, methodName: x.methodName, country: x.country, phone: x.phone, local: x.local, amountUsd: fromUnits(x.amountUnits), feeUsd: fromUnits(x.feeUnits ?? 0), createdAt: x.createdMs ?? 0, reference: x.reference ?? null, note: x.note ?? null, reason: x.reason ?? null }; });
    return Response.json({ settings: await momoSettings(), limits: MOMO_LIMITS, configured: feexConfigured(), items });
  } catch (e) { return fail(e); }
}
const num = (k: keyof typeof MOMO_LIMITS) => z.number().min(MOMO_LIMITS[k][0]).max(MOMO_LIMITS[k][1]);
const Settings = z.object({ enabled: z.boolean(), mode: z.enum(['manual', 'auto']), marginBps: num('marginBps').int(), fixedUsd: num('fixedUsd'), feeBps: num('feeBps').int(), bufferBps: num('bufferBps').int(), minUsd: num('minUsd'), maxUsd: num('maxUsd') });
export async function PUT(req: Request) {
  try { const a = await requireAdmin(req); const b = Settings.parse(await req.json()); const next = sanitizeMomo(b);
    await db.doc('fiat_settings/payout').set(next); await audit(a.uid, 'momo.settings', next).catch(() => {});
    return Response.json({ settings: next });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
const Action = z.object({ id: z.string().regex(/^mm_[0-9a-f]{32}$/), action: z.enum(['send', 'paid', 'reject', 'check']), note: z.string().trim().max(200).optional() });
export async function POST(req: Request) {
  try { const a = await requireAdmin(req); const b = Action.parse(await req.json());
    if (!(await db.doc(`momo_withdrawals/${b.id}`).get()).exists) throw new HttpError(404, 'not_found');
    const open = ['pending_admin', 'needs_review', 'queued'];
    if (b.action === 'send') { if ((await sendMomo(b.id, 'pending_admin')) === 'skipped') throw new HttpError(409, 'already_resolved'); }
    else if (b.action === 'check') await checkMomo(b.id);
    else if (b.action === 'paid') { if (!(await finishMomo(b.id, true, open, { manual: true, approvedBy: a.uid, adminRef: b.note ?? null }))) throw new HttpError(409, 'already_resolved'); }
    else { if ((b.note ?? '').length < 3) throw new HttpError(400, 'invalid_request'); if (!(await finishMomo(b.id, false, open, { rejectedBy: a.uid }, b.note))) throw new HttpError(409, 'already_resolved'); }
    await audit(a.uid, 'momo.' + b.action, { id: b.id, note: b.note ?? null }).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
