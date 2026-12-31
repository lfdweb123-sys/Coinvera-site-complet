// Fin d'appel signalée par l'opérateur : durée réelle, puis décompte.
import { signedParams } from '@/lib/calls/webhook';
import { callEnded } from '@/lib/calls/sessions';
import { error } from '@/lib/log';
export async function POST(req: Request) {
  const r = await signedParams(req); if (!r) return new Response('invalid signature', { status: 403 });
  const id = r.q.get('s') ?? '', status = String(r.params.get('CallStatus') ?? '');
  if (!/^[\w-]{1,200}$/.test(id) || !['completed', 'busy', 'failed', 'no-answer', 'canceled'].includes(status)) return new Response('', { status: 204 });
  try { await callEnded(id, r.q.get('l') === 'b' ? 'b' : 'a', Number(r.params.get('CallDuration') ?? 0) || 0); }
  catch (e) { error('translate.status_failed', { message: (e as Error).message }); return new Response('retry', { status: 500 }); }
  return new Response('', { status: 204 });
}
