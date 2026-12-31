// Connexion audio du traducteur. L'autorisation est donnée par le jeton envoyé dans le premier message (jamais dans l'adresse).
import { upgradeWebSocket } from '@vercel/functions';
import { relay } from '@/lib/calls/relay';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  if ((req.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') return new Response('upgrade required', { status: 426 });
  return upgradeWebSocket(ws => relay(ws as never), { maxPayload: 300_000 });
}
