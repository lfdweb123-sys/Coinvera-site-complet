import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { db } from '@/lib/firebase-admin';
import { createLock, lockView, releaseMine, VAULT_MAX, VAULT_MIN } from '@/lib/vault';
// Compte bloqué. GET : mes dépôts (les échéances atteintes sont débloquées au passage) ; POST : nouveau dépôt à bloquer (la date de déblocage est définitive).
export async function GET(req: Request) {
  try { const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden'); await releaseMine(u.uid).catch(() => 0);
    const docs = (await db.collection('vault_locks').where('merchantId', '==', u.uid).get()).docs, now = Date.now(), items = docs.map(d => lockView(d.id, d.data(), now)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
    const locked = docs.filter(d => d.data().status === 'locked'), sum = locked.reduce((a, d) => a + d.data().amountUnits, 0);
    return Response.json({ items, lockedUsd: sum / 1e6, count: locked.length, next: locked.length ? Math.min(...locked.map(d => d.data().unlockAt as number)) : null, min: VAULT_MIN, max: VAULT_MAX }); } catch (e) { return fail(e); }
}
export async function POST(req: Request) {
  try { const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden'); await rateLimit('vault_' + u.uid, 10, 3600);
    const b = z.object({ name: z.string().max(120), amount: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/), date: z.string().max(10) }).parse(await req.json());
    return Response.json(await createLock(u.uid, b), { status: 201 }); } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
