import { fail, HttpError, requireUser } from '@/lib/auth';
import { receiptNumber, renderReceiptPdf, usd, type ReceiptRow } from '@/lib/receipt';
import { orderRef } from '@/lib/tv/orders';
import { countryName } from '@/lib/tv/countries';
// Reçu d'une commande réellement payée et réussie, sans code ni numéro complet.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); const { id } = await ctx.params; const o = (await orderRef(id).get()).data();
    if (!o || o.merchantId !== u.uid) throw new HttpError(404, 'not_found');
    if (o.status !== 'successful' || o.money !== 'charged') throw new HttpError(409, 'tv_receipt_unavailable');
    const rows: ReceiptRow[] = [['Produit', o.title + (o.bouquet ? ' · ' + o.bouquet : '')], ['Pays', countryName(o.country)], ...(o.subscriberMasked ? [['Numéro d’abonné', o.subscriberMasked] as ReceiptRow] : []),
      ['Montant', `${o.localAmount} ${o.localCurrency}`], ['Prix du service', usd(o.baseUnits)], ['Frais de l’opérateur', usd(o.providerFeeUnits)], ['Frais Coinvera', usd(o.feeUnits)], ['Référence', id.split('_').pop()!]];
    const pdf = renderReceiptPdf({ number: receiptNumber(id.split('_').pop()!), date: new Date(o.createdAtMs), heading: 'Reçu', description: o.kind === 'gift' ? 'Achat d’une carte cadeau' : 'Paiement d’un abonnement TV', rows, totalLabel: 'Total débité du solde', total: usd(o.priceUnits) });
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="recu-${receiptNumber(id.split('_').pop()!)}.pdf"`, 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
