import crypto from 'node:crypto';
import { commsConfig, secretOf } from '@/lib/comms/config';
import { applyStatus, receive } from '@/lib/comms/sms';
import { refreshBundle } from '@/lib/comms/compliance';
import { error, warn } from '@/lib/log';
import { SITE } from '@/lib/site';
// Webhooks Twilio. Signature X-Twilio-Signature : base64(HMAC-SHA1(jeton, URL + paramètres triés)). L'URL est celle que nous avons nous-mêmes transmise.
export async function POST(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params; if (kind !== 'status' && kind !== 'inbound' && kind !== 'bundle') return new Response('not found', { status: 404 });
  const params = new URLSearchParams(await req.text()), c = await commsConfig(), token = secretOf(c.twilioTokenEnc);
  if (!token) return new Response('not configured', { status: 503 });
  const data = `${SITE}/api/webhooks/twilio/${kind}` + [...params.keys()].sort().map(k => k + params.get(k)).join('');
  const a = Buffer.from(crypto.createHmac('sha1', token).update(data).digest('base64')), b = Buffer.from(req.headers.get('x-twilio-signature') ?? '');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { warn('webhook.invalid_signature', { provider: 'twilio' }); return new Response('invalid signature', { status: 403 }); }
  try {
    if (kind === 'status') await applyStatus('twilio', String(params.get('MessageSid') ?? ''), String(params.get('MessageStatus') ?? ''), params.get('ErrorCode') ?? undefined);
    else if (kind === 'bundle') await refreshBundle(String(params.get('BundleSid') ?? ''));   // le statut est relu chez le fournisseur
    else { const from = String(params.get('From') ?? ''), to = String(params.get('To') ?? ''), wa = from.startsWith('whatsapp:');
      await receive('twilio', wa ? 'whatsapp' : 'sms', { providerId: String(params.get('MessageSid') ?? ''), from: from.replace('whatsapp:', ''), to: to.replace('whatsapp:', ''), body: String(params.get('Body') ?? '') }); }
  } catch (e) { error('comms.webhook_failed', { provider: 'twilio', message: (e as Error).message }); return new Response('retry', { status: 500 }); }
  return new Response('<Response></Response>', { headers: { 'Content-Type': 'text/xml' } });
}
