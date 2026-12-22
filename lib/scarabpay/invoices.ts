import { db } from '@/lib/firebase-admin';
import { alertAdmins } from '@/lib/admin-alert';
import { readCollection, settleCollection } from '@/lib/collect';
import { info, warn, error } from '@/lib/log';
import { notifyMerchant } from '@/lib/webhooks';
import { notify, merchantLabel } from '@/lib/audit';
import { receiptPayment } from '@/lib/receipt-events';
import { onCaisseWebhook } from '@/lib/caisse/pay';
// Événements « invoice.* » de ScarabPay (encaissements), reçus sur le webhook ScarabPay déjà déclaré (/api/webhooks/scarab) : aucune action manuelle.
// Un webhook seul ne crédite jamais : l'état réel de la facture est relu chez ScarabPay (readCollection). Paiement tardif complet ou incomplet : crédité automatiquement (voir collect.ts).
// 2xx = pris en compte ou sans objet ; 5xx = ScarabPay réessaie (jusqu'à 8 fois) ; le crédit est idempotent.
export async function handleInvoiceEvent(name: string, ev: any): Promise<Response> {
  const data = ev?.data ?? {}; const invoiceId = String(data.id ?? ''), txId = String(data.order_id ?? '');
  if (!/^inv_[A-Za-z0-9]+$/.test(invoiceId) || !txId || txId.includes('/')) { warn('scarabpay.webhook_bad_invoice', { event: name }); return new Response('OK'); }
  const p = await db.doc(`transactions/${txId}`).get(); const d = p.data();
  if (!d && ev.sandbox !== true && await onCaisseWebhook(invoiceId)) return new Response('OK');   // facture de la caisse : l'état est relu chez ScarabPay avant tout crédit
  if (!d || d.processorChargeId !== invoiceId) { warn('scarabpay.webhook_unknown_invoice', { invoiceId, txId }); return new Response('OK'); }   // jamais créditer une transaction qui ne porte pas CETTE facture
  if (ev.sandbox === true || d.mode !== 'live') { warn('scarabpay.webhook_mode_mismatch', { invoiceId, txId }); return new Response('OK'); }
  if (!['invoice.paid', 'invoice.late', 'invoice.underpaid', 'invoice.expired', 'invoice.updated'].includes(name)) return new Response('OK');
  let partial = false;
  try {
    const ch = await readCollection(d.mode, invoiceId, txId);   // double contrôle ; une erreur réseau renvoie 500 : ScarabPay réessaie
    if (ch.status !== 'paid') { info('webhook.not_paid', { invoiceId, status: ch.status, event: name }); return new Response('OK'); }   // incomplet non expiré : le client peut encore compléter ; le cron relit ensuite
    partial = (await settleCollection(txId, ch)).partial;
  } catch (e) {
    const m = (e as Error).message;
    if (m === 'amount_mismatch' || m === 'invalid_net' || m === 'order_mismatch') {   // incohérence définitive (jamais attendue) : on prévient, sans réessayer
      error('scarabpay.settle_rejected', { invoiceId, txId, message: m }); await alertAdmins('Paiement ScarabPay non crédité', ['Un paiement confirmé par ScarabPay a été refusé par les contrôles de cohérence. Le marchand n’a pas été crédité.'], [...(d.merchantId ? [['Utilisateur', await merchantLabel(String(d.merchantId)).catch(() => String(d.merchantId))] as [string, string]] : []), ['Transaction', txId], ['Facture', invoiceId], ['Motif', m]]); return new Response('OK');
    }
    error('scarabpay.webhook_failed', { invoiceId, txId, message: m }); return new Response('retry', { status: 500 });
  }
  if (!d.purpose && d.mode === 'live' && d.status !== 'confirmed') {
    await notify(d.merchantId, 'Paiement confirmé', partial ? `Transaction ${txId} : paiement incomplet crédité pour le montant reçu` : `Transaction ${txId}`);
    await notifyMerchant(d.merchantId, 'payment.confirmed', { id: txId, orderRef: d.orderRef ?? null, ...(partial ? { partial: true } : {}) });
  }
  if (!d.purpose && d.mode === 'live') await receiptPayment(txId);   // idempotent : rejoue aussi un reçu dont l'envoi avait échoué
  return new Response('OK');
}
