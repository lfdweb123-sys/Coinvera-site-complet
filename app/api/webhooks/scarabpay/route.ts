import { db } from '@/lib/firebase-admin';
import { alertAdmins } from '@/lib/admin-alert';
import { readCollection } from '@/lib/collect';
import { settlePayment } from '@/lib/settle';
import { verifyWebhookSignature } from '@/lib/scarabpay/client';
import { info, warn, error } from '@/lib/log';
import { notifyMerchant } from '@/lib/webhooks';
import { notify } from '@/lib/audit';
import { receiptPayment } from '@/lib/receipt-events';
// Webhook ScarabPay (URL à déclarer dans l'onglet « Développeurs » de ScarabPay : https://www.coinvera.me/api/webhooks/scarabpay ; secret dans SCARABPAY_WEBHOOK_SECRET).
// Sécurité : signature HMAC-SHA256 sur le corps brut (horodatage ≤ 5 min), puis DOUBLE CONTRÔLE de la facture auprès de ScarabPay : un webhook seul ne crédite jamais personne.
// Réponses : 2xx = pris en compte (ou sans objet) ; 5xx = ScarabPay réessaie (jusqu'à 8 fois) ; un même événement peut arriver plusieurs fois : le crédit est idempotent (settlePayment).
export async function POST(req: Request) {
  const raw = await req.text(); const secret = process.env.SCARABPAY_WEBHOOK_SECRET?.trim();
  if (!secret) { error('scarabpay.webhook_not_configured', {}); return new Response('not configured', { status: 503 }); }
  if (!verifyWebhookSignature(raw, req.headers.get('x-scarabpay-signature'), secret)) { warn('webhook.invalid_signature', { provider: 'scarabpay' }); return new Response('invalid signature', { status: 400 }); }
  let ev: any; try { ev = JSON.parse(raw); } catch { return new Response('invalid body', { status: 400 }); }
  const name = String(ev?.event ?? req.headers.get('x-scarabpay-event') ?? ''), data = ev?.data ?? {};
  info('webhook.received', { provider: 'scarabpay', event: name, delivery: req.headers.get('x-scarabpay-delivery') ?? undefined });
  if (!name.startsWith('invoice.')) return new Response('OK');   // ping, dépôts sur adresses statiques, retraits… : sans objet pour les encaissements
  const invoiceId = String(data.id ?? ''), txId = String(data.order_id ?? '');
  if (!/^inv_[A-Za-z0-9]+$/.test(invoiceId) || !txId || txId.includes('/')) { warn('scarabpay.webhook_bad_invoice', { event: name }); return new Response('OK'); }
  const pRef = db.doc(`transactions/${txId}`), p = await pRef.get(); const d = p.data();
  if (!d || d.processorChargeId !== invoiceId) { warn('scarabpay.webhook_unknown_invoice', { invoiceId, txId }); return new Response('OK'); }   // jamais créditer une transaction qui ne porte pas CETTE facture
  if ((ev.sandbox === true) !== (d.mode === 'test')) { warn('scarabpay.webhook_mode_mismatch', { invoiceId, txId }); return new Response('OK'); }
  if (name === 'invoice.underpaid' || name === 'invoice.late') {   // argent reçu par ScarabPay mais pas crédité chez nous : décision humaine
    if (d.mode === 'live') { warn('scarabpay.payment_needs_review', { event: name, invoiceId, txId }); await alertAdmins(name === 'invoice.late' ? 'Paiement reçu après expiration' : 'Paiement incomplet reçu', ['ScarabPay signale un paiement qui ne peut pas être crédité automatiquement. Le marchand n’a pas été crédité.', 'Vérifiez la facture chez ScarabPay, puis régularisez manuellement.'], [['Transaction', txId], ['Facture', invoiceId], ['Événement', name], ['Montant reçu', String(data.paid_amount ?? '?') + ' USD'], ['Montant dû', String(data.amount ?? '?') + ' USD']]); }
    return new Response('OK');
  }
  if (name !== 'invoice.paid') return new Response('OK');
  try {
    const ch = await readCollection(d.mode, invoiceId, txId);   // double contrôle auprès de ScarabPay ; une erreur réseau renvoie 500 : ScarabPay réessaie
    if (ch.status !== 'paid') { info('webhook.not_paid', { invoiceId, status: ch.status }); return new Response('OK'); }
    await settlePayment(txId, ch);
  } catch (e) {
    const m = (e as Error).message;
    if (m === 'amount_mismatch' || m === 'invalid_net' || m === 'order_mismatch') {   // erreur définitive : inutile de réessayer, un humain doit trancher
      error('scarabpay.settle_rejected', { invoiceId, txId, message: m }); await alertAdmins('Paiement ScarabPay non crédité', ['Un paiement confirmé par ScarabPay a été refusé par les contrôles de cohérence. Le marchand n’a pas été crédité.'], [['Transaction', txId], ['Facture', invoiceId], ['Motif', m]]); return new Response('OK');
    }
    error('scarabpay.webhook_failed', { invoiceId, txId, message: m }); return new Response('retry', { status: 500 });
  }
  if (!d.purpose && d.mode === 'live' && d.status !== 'confirmed') {
    await notify(d.merchantId, 'Paiement confirmé', `Transaction ${txId}`);
    await notifyMerchant(d.merchantId, 'payment.confirmed', { id: txId, orderRef: d.orderRef ?? null });
  }
  if (!d.purpose && d.mode === 'live') await receiptPayment(txId);   // idempotent : rejoue aussi un reçu dont l'envoi avait échoué
  return new Response('OK');
}
