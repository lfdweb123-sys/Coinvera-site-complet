import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin, HttpError } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { unlockAccount, unblockIp } from '@/lib/security';
// Alertes de sécurité automatiques : liste (alertes, comptes verrouillés, adresses bloquées) et déblocage par un administrateur. Chaque déblocage est journalisé.
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const [al, lk, ips] = await Promise.all([db.collection('security_alerts').orderBy('createdAt', 'desc').limit(100).get(), db.collection('merchants').where('securityLock.at', '>', 0).limit(200).get(), db.collection('blocked_ips').where('until', '>', Date.now()).limit(200).get()]);
    return Response.json({
      alerts: al.docs.map(d => { const x = d.data(); return { id: d.id, type: x.type, target: x.target, email: x.email ?? null, kind: x.kind, kindLabel: x.kindLabel, detail: x.detail, status: x.status, at: x.createdAt?.toDate?.().getTime?.() ?? null }; }),
      locked: lk.docs.map(d => { const x = d.data(); return { uid: d.id, email: x.email, name: x.fullName ?? null, at: x.securityLock.at, kind: x.securityLock.kind, detail: x.securityLock.detail }; }),
      ips: ips.docs.map(d => d.data()),
    });
  } catch (e) { return fail(e); }
}
const B = z.discriminatedUnion('action', [z.object({ action: z.literal('unlock'), uid: z.string().min(1).max(128) }), z.object({ action: z.literal('unblock'), ip: z.string().min(3).max(60) })]);
export async function POST(req: Request) {
  try {
    const a = await requireAdmin(req); const b = B.parse(await req.json());
    if (b.action === 'unlock') { if (!(await db.doc(`merchants/${b.uid}`).get()).exists) throw new HttpError(404, 'not_found'); await unlockAccount(b.uid); await audit(a.uid, 'security.unlock_account', { uid: b.uid }); }
    else { await unblockIp(b.ip); await audit(a.uid, 'security.unblock_ip', { ip: b.ip }); }
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_input' }, { status: 400 }) : fail(e); }
}
