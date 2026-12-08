import { db } from '@/lib/firebase-admin';
import { warn } from '@/lib/log';
import { handleEvent, verifyWebhook } from '@/lib/scarab/webhook';
import { handleInvoiceEvent } from '@/lib/scarabpay/invoices';
import { verifyWebhookSignature } from '@/lib/scarabpay/client';
// Webhook ScarabPay UNIQUE : cartes pro (événements « type ») ET encaissements crypto (événements « invoice.* », voir lib/scarabpay/invoices.ts). Secret : SCARABPAY_WEBHOOK_SECRET ; si le projet d'encaissement a son propre secret, SCARABPAY_PAY_WEBHOOK_SECRET (les deux sont acceptés).
// Ancien commentaire : webhook dédié à la Virtuals cards pro. À enregistrer dans le portail ScarabPay (/portal/webhooks) :
// URL https://www.coinvera.me/api/webhooks/scarab ; le secret de signature (affiché une seule fois) va dans SCARABPAY_WEBHOOK_SECRET.
// Ordre : corps brut -> signature -> déduplication (X-ScarabPay-Delivery) -> traitement -> 200. Le code de vérification (card.activation_code) n'est jamais relivré : pas de relecture possible.
export async function POST(req: Request) {
  const raw = await req.text(); const secrets = [process.env.SCARABPAY_WEBHOOK_SECRET, process.env.SCARABPAY_PAY_WEBHOOK_SECRET].map(x => x?.trim()).filter((x): x is string => !!x);
  if (!secrets.length) { warn('scarab.webhook_no_secret'); return new Response('not configured', { status: 503 }); }
  const sig = req.headers.get('x-scarabpay-signature') ?? '';
  if (!secrets.some(k => verifyWebhook(raw, sig, k))) { warn('scarab.webhook_bad_signature'); return new Response('invalid signature', { status: 401 }); }
  let body: any; try { body = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
  const evName = String(body?.event ?? req.headers.get('x-scarabpay-event') ?? '');
  if (evName.startsWith('invoice.')) {   // encaissement : horodatage ≤ 5 min exigé, traitement idempotent (pas de déduplication nécessaire)
    if (!secrets.some(k => verifyWebhookSignature(raw, sig, k))) { warn('scarab.webhook_bad_signature', { invoice: true }); return new Response('invalid signature', { status: 400 }); }
    return handleInvoiceEvent(evName, body);
  }
  const type = String(body?.type ?? req.headers.get('x-scarabpay-event') ?? ''); const delivery = (req.headers.get('x-scarabpay-delivery') ?? '').replace(/[^0-9A-Za-z]/g, '');
  const ref = delivery ? db.doc(`scarab_events/${delivery}`) : null;
  if (ref) { try { await ref.create({ type, createdAt: Date.now() }); } catch { return new Response('ok'); } }   // livraison déjà traitée (les nouvelles tentatives gardent le même identifiant)
  try { await handleEvent(type, body?.data ?? {}); }
  catch (e) { warn('scarab.webhook_failed', { type, message: (e as Error).message }); if (ref) await ref.delete().catch(() => {}); return new Response('retry', { status: 500 }); }
  return new Response('ok');
}
