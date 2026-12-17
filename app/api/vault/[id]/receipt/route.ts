import { z } from 'zod';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { db } from '@/lib/firebase-admin';
import { renderReceiptPdf } from '@/lib/receipt';
import { vaultReceipt } from '@/lib/receipt-events';
// Reçu PDF d'un dépôt en compte bloqué : généré EN MÉMOIRE à chaque demande, jamais stocké. Refusé tant que le dépôt n'est pas réellement payé.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit('vaultrec_' + u.uid, 30, 3600); const id = z.string().regex(/^[0-9A-Za-z]{20}$/).parse((await params).id);
    const o = (await db.doc(`vault_locks/${id}`).get()).data(); if (!o || o.merchantId !== u.uid) throw new HttpError(404, 'not_found');
    const r = vaultReceipt(id, o); if (!r) throw new HttpError(409, 'not_paid');
    return new Response(new Uint8Array(renderReceiptPdf(r)), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.number}.pdf"`, 'Cache-Control': 'no-store' } }); }
  catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
