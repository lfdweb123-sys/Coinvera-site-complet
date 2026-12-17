import { fail, requireAdmin } from '@/lib/auth';
import { vaultReceipt } from '@/lib/receipt-events';
import { renderReceiptPdf } from '@/lib/receipt';
import { cleanName } from '@/lib/vault';
// Aperçu administrateur du reçu de compte bloqué : données d'exemple, marqué « SPÉCIMEN », généré en mémoire, rien n'est écrit en base ni envoyé.
export async function GET(req: Request) {
  try { await requireAdmin(req); const q = new URL(req.url).searchParams, momo = q.get('via') === 'mobile_money', amt = Math.min(10000, Math.max(5, Number(q.get('amount')) || 100)), now = Date.now();
    const r = vaultReceipt('SPECIMEN0000000000000', { depositorName: cleanName(q.get('name') ?? '') || 'Nom du déposant', amountUnits: Math.round(amt * 100) * 1e4, unlockAt: now + 180 * 86_400_000, createdAt: now, status: 'locked', paidAt: now, receiptNo: 'SPECIMEN',
      paidVia: momo ? { type: 'mobile_money', method: 'MTN Bénin', ref: 'EXEMPLE' } : { type: 'crypto', cur: 'USDT', txid: 'EXEMPLE' } })!;
    return new Response(new Uint8Array(renderReceiptPdf({ ...r, specimen: true })), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="specimen-compte-bloque.pdf"', 'Cache-Control': 'no-store' } }); } catch (e) { return fail(e); }
}
