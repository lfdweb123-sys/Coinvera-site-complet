import { dropAllDevices } from '@/lib/push';
import { z } from 'zod';
import { adminAuth, db } from '@/lib/firebase-admin';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { audit, notifyQuiet } from '@/lib/audit';
import { fromUnits } from '@/lib/money';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await requireAdmin(req); const { id } = await params; const m = (await db.doc(`merchants/${id}`).get()).data(); if (!m) throw new HttpError(404, 'not_found');
    const b = (await db.doc(`balances/${id}`).get()).data() ?? {}; const f = (k: string) => fromUnits(b[k] ?? 0);
    return Response.json({ id, fullName: m.fullName ?? '', email: m.email ?? '', status: m.status, available: f('available'), cardCredit: f('card_credit'), scarabCredit: f('scarab_credit') });
  } catch (e) { return fail(e); }
}
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const a = await requireAdmin(req); const { id } = await params; const { status } = z.object({ status: z.enum(['active', 'suspended']) }).parse(await req.json());
    if ((await db.doc(`admins/${id}`).get()).exists) throw new HttpError(403, 'protected_admin');
    await db.doc(`merchants/${id}`).update({ status, updatedAt: new Date() });
    await adminAuth.updateUser(id, { disabled: status === 'suspended' }); if (status === 'active') await notifyQuiet(id, 'Compte réactivé', 'Votre compte est de nouveau actif.');
    if (status === 'suspended') { await notifyQuiet(id, 'Compte suspendu', 'Votre compte est suspendu. Contactez le support.'); await adminAuth.revokeRefreshTokens(id); await dropAllDevices(id).catch(() => {}); }
    await audit(a.uid, 'merchant.' + status, { merchantId: id });
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
