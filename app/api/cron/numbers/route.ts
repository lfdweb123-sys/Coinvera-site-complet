import { cronAllowed } from '@/lib/cron';
import { sweep } from '@/lib/numbers/orders';
import { sweepNumbers } from '@/lib/comms/numbers';
import { sweepMessages } from '@/lib/comms/sms';
import { sweepDomains } from '@/lib/hosting/domains';
import { sweepMail } from '@/lib/hosting/mail';
import { sweepOrders } from '@/lib/hosting/follow';
import { sweepTv } from '@/lib/tv/orders';
import { sweepSubs } from '@/lib/subs/orders';
import { sweepExchange } from '@/lib/exchange/transak';
import { sweepTranslate } from '@/lib/calls/sessions';
import { sweepFormation } from '@/lib/formation/orders';
// À planifier toutes les 5 minutes sur cron-job.org (GET, en-tête Authorization: Bearer $CRON_SECRET). Filet de sécurité : relit chez 5sim chaque commande en attente ou d'issue incertaine
// et rembourse (délai dépassé, annulée, refusée) même si l'utilisateur a fermé la page.
export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response('forbidden', { status: 403 });
  const out = await sweep();
  const comms = await sweepNumbers().catch(() => null); const messages = await sweepMessages().catch(() => null);   // SMS et numéros dédiés (même tâche planifiée, pas de nouveau cron)
  const domains = await sweepDomains().catch(() => null); const mail = await sweepMail().catch(() => null);   // échéances des domaines et des offres e-mail
  const orders = await sweepOrders().catch(() => null);   // commandes en attente chez le fournisseur : finalisées ou remboursées seules
  const tv = await sweepTv().catch(() => null);   // TV et cartes cadeaux : relecture des commandes ouvertes
  const subs = await sweepSubs().catch(() => null);   // VPN et IP : préparation, rappels et expirations
  const exchange = await sweepExchange().catch(() => null);   // échanges crypto : relecture des ordres ouverts
  const formation = await sweepFormation().catch(() => null);   // création d’entreprise : paiements restés en suspens
  const translate = await sweepTranslate().catch(() => null);   // appels traduits abandonnés : décompte et retour des fonds
  return Response.json({ ok: true, ...out, comms, messages, domains, mail, orders, tv, subs, exchange, formation, translate });
}
