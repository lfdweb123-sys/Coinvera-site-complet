import { z } from 'zod';
import { byMerchant } from '@/lib/serialize';
import { guard, REF } from '@/lib/smspva/guard';
import { createOrder, syncMine, view } from '@/lib/smspva/orders';
// Historique de l'utilisateur (paginé).
export const GET = guard(async (req, _c, u) => {
  await syncMine(u.uid).catch(() => {});   // code reçu, expiration, remboursement : à jour dès l'ouverture de l'historique, sans dépendre d'une tâche planifiée
  const r = await byMerchant('smspva_orders', u.uid, req, (x: any) => !x.archived);
  return Response.json({ ...r, items: r.items.map((x: any) => view(x.id, x)) });
});
// Achat : montant réservé sur le solde disponible, numéro délivré, remboursement immédiat en cas d'échec.
const Body = z.object({ ref: REF, service: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), country: z.string().regex(/^[A-Za-z]{2}$/), operator: z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/).optional(), voice: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional() });
export const POST = guard(async (req, _c, u) => Response.json(await createOrder(u.uid, Body.parse(await req.json()))));
