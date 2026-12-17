import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { lockView, release } from '@/lib/vault';
const ID = z.string().regex(/^[0-9A-Za-z]{20}$/);
// État d'un compte bloqué (suivi du paiement) ; POST : récupération à l'échéance (refusée avant la date, sans exception).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); const id = ID.parse((await params).id), o = (await db.doc(`vault_locks/${id}`).get()).data(); if (!o || o.merchantId !== u.uid) throw new HttpError(404, 'not_found'); return Response.json(lockView(id, o)); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); const id = ID.parse((await params).id), o = (await db.doc(`vault_locks/${id}`).get()).data(); if (!o || o.merchantId !== u.uid) throw new HttpError(404, 'not_found');
    if (o.status === 'locked' && o.unlockAt > Date.now()) throw new HttpError(409, 'still_locked'); if (o.status !== 'locked' && o.status !== 'released') throw new HttpError(409, 'not_paid');
    await release(id); return Response.json(lockView(id, (await db.doc(`vault_locks/${id}`).get()).data()!)); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
