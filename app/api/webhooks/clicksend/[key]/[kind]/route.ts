import crypto from 'node:crypto';
import { commsConfig } from '@/lib/comms/config';
import { applyStatus, receive } from '@/lib/comms/sms';
import { error, warn } from '@/lib/log';
import { logEvent } from '@/lib/comms/events';
// Webhooks ClickSend (x-www-form-urlencoded). Le fournisseur ne signe pas ses envois : l'adresse contient un secret propre à Coinvera.
export async function POST(req: Request, ctx: { params: Promise<{ key: string; kind: string }> }) {
  const { key, kind } = await ctx.params, c = await commsConfig();
  const a = Buffer.from(key), b = Buffer.from(c.hookKey);
  if (!c.hookKey || a.length !== b.length || !crypto.timingSafeEqual(a, b)) { warn('webhook.invalid_signature', { provider: 'clicksend' }); return new Response('forbidden', { status: 403 }); }
  const p = new URLSearchParams(await req.text());
  try {
    if (kind === 'receipts') { const code = p.get('status_code'); const status = code === '201' ? 'delivered' : code === '301' ? 'undelivered' : ''; if (status) await applyStatus('clicksend', String(p.get('message_id') ?? p.get('messageid') ?? ''), status, p.get('error_code') || undefined); }
    else if (kind === 'inbound') { const to = new URL(req.url).searchParams.get('n') ?? '';   // numéro Coinvera qui a reçu le message (inscrit dans la règle)
      await receive('clicksend', 'sms', { providerId: String(p.get('message_id') ?? ''), from: String(p.get('from') ?? ''), to, body: String(p.get('body') ?? p.get('message') ?? '') }); }
    else return new Response('not found', { status: 404 });
    await logEvent('clicksend', kind, { ref: String(p.get('message_id') ?? ''), status: String(p.get('status_code') ?? 'received'), error: String(p.get('error_code') ?? '') });
  } catch (e) { error('comms.webhook_failed', { provider: 'clicksend', message: (e as Error).message }); return new Response('retry', { status: 500 }); }
  return new Response('OK');
}
