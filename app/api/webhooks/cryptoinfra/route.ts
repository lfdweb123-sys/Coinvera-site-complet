import { db } from '@/lib/firebase-admin';
import { alertAdmins } from '@/lib/admin-alert';
import { providerOf, readCollection, settleCollection } from '@/lib/collect';
import { gatewayStatus, verifyGatewaySignature } from '@/lib/cryptoinfra-pay';
import { info, warn, error } from '@/lib/log';
import { notifyMerchant } from '@/lib/webhooks';
import { notify } from '@/lib/audit';
import { receiptPayment } from '@/lib/receipt-events';
// Événements « payment.* » de la passerelle CryptoInfra. L'adresse est transmise avec chaque paiement : rien à déclarer chez le prestataire.
// Le message n'est qu'un signal : l'état réel est relu auprès du prestataire avant tout crédit (idempotent). 5xx = nouvelle tentative.
export async function POST(req: Request) {
  const raw = await req.text(); const g = await gatewayStatus();
  if (!g.secret) return new Response('not configured', { status: 503 });
  if (!verifyGatewaySignature(raw, req.headers.get('x-cryptoinfra-signature'), g.secret)) { warn('webhook.invalid_signature', { provider: 'cryptoinfra' }); return new Response('invalid signature', { status: 400 }); }
  let ev: any; try { ev = JSON.parse(raw); } catch { return new Response('invalid body', { status: 400 }); }
  const p = ev?.data ?? ev, txId = String(p?.order_id ?? '');
  if (!txId || txId.includes('/')) return new Response('OK');
  const d = (await db.doc(`transactions/${txId}`).get()).data(); const charge = String(d?.processorChargeId ?? '');
  if (!d || d.mode !== 'live' || providerOf(charge) !== 'cryptoinfra') { warn('cryptoinfra.webhook_unknown_payment', { txId }); return new Response('OK'); }
  let partial = false;
  try {
    const ch = await readCollection(d.mode, charge, txId);
    if (ch.status !== 'paid') { info('webhook.not_paid', { txId, status: ch.status }); return new Response('OK'); }
    partial = (await settleCollection(txId, ch)).partial;
  } catch (e) {
    const m = (e as Error).message;
    if (m === 'amount_mismatch' || m === 'invalid_net' || m === 'order_mismatch') { error('cryptoinfra.settle_rejected', { txId, message: m }); await alertAdmins('Paiement crypto non crédité', ['Un paiement confirmé par CryptoInfra a été refusé par les contrôles de cohérence. Le marchand n’a pas été crédité.'], [['Transaction', txId], ['Motif', m]]); return new Response('OK'); }
    error('cryptoinfra.webhook_failed', { txId, message: m }); return new Response('retry', { status: 500 });
  }
  if (!d.purpose && d.status !== 'confirmed') {
    await notify(d.merchantId, 'Paiement confirmé', partial ? `Transaction ${txId} : paiement incomplet crédité pour le montant reçu` : `Transaction ${txId}`);
    await notifyMerchant(d.merchantId, 'payment.confirmed', { id: txId, orderRef: d.orderRef ?? null, ...(partial ? { partial: true } : {}) });
  }
  if (!d.purpose) await receiptPayment(txId);
  return new Response('OK');
}
