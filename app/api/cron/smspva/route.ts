import { cronAllowed } from '@/lib/cron';
import { smspvaEnabled } from '@/lib/smspva/api';
import { sweep } from '@/lib/smspva/orders';
import { sweepRentals } from '@/lib/smspva/rentals';
// À planifier toutes les 5 minutes sur cron-job.org (GET, en-tête Authorization: Bearer $CRON_SECRET). Filet de sécurité : relit chez SMSPVA chaque commande en attente ou d'issue incertaine
// et rembourse (délai dépassé, fermée, refusée) même si l'utilisateur a fermé la page.
export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('forbidden', { status: 403 });
  if (!smspvaEnabled()) return Response.json({ ok: true, skipped: 'smspva_disabled' });
  const orders = await sweep(); const rentals = await sweepRentals().catch(() => ({ checked: 0, errors: 1 }));
  return Response.json({ ok: true, ...orders, rentals });
}
