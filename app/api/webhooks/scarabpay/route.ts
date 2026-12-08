import { verifyWebhookSignature } from '@/lib/scarabpay/client';
import { handleInvoiceEvent } from '@/lib/scarabpay/invoices';
import { db } from '@/lib/firebase-admin';
import { error, info, warn } from '@/lib/log';
// Webhook d'ENCAISSEMENT ScarabPay (projet de paiement), distinct du webhook des cartes (/api/webhooks/scarab) et de celui du prestataire d'encaissement historique (/api/webhooks/processor).
// URL à déclarer dans l'onglet « Développeurs » du projet de paiement : https://www.coinvera.me/api/webhooks/scarabpay ; son secret va dans SCARABPAY_PAY_WEBHOOK_SECRET (jamais celui des cartes).
// Signature HMAC-SHA256 sur le corps brut (horodatage ≤ 5 min), puis double contrôle de la facture auprès de ScarabPay (lib/scarabpay/invoices.ts).
export async function POST(req: Request) {
  const raw = await req.text(); const secret = process.env.SCARABPAY_PAY_WEBHOOK_SECRET?.trim();
  if (!secret) { error('scarabpay.webhook_not_configured', {}); return new Response('not configured', { status: 503 }); }
  if (!verifyWebhookSignature(raw, req.headers.get('x-scarabpay-signature'), secret)) { warn('webhook.invalid_signature', { provider: 'scarabpay' }); return new Response('invalid signature', { status: 400 }); }
  let ev: any; try { ev = JSON.parse(raw); } catch { return new Response('invalid body', { status: 400 }); }
  const name = String(ev?.event ?? req.headers.get('x-scarabpay-event') ?? '');
  info('webhook.received', { provider: 'scarabpay', event: name, delivery: req.headers.get('x-scarabpay-delivery') ?? undefined });
  try { await db.doc('system/scarabpay_webhook').set({ lastAt: Date.now(), lastEvent: name }); } catch { /* simple témoin d'activité pour l'administration */ }
  if (!name.startsWith('invoice.')) return new Response('OK');   // ping, dépôts sur adresses statiques, retraits… : sans objet pour les encaissements
  return handleInvoiceEvent(name, ev);
}
