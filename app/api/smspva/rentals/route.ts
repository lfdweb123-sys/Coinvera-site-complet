import { z } from 'zod';
import { byMerchant } from '@/lib/serialize';
import { guard, REF } from '@/lib/smspva/guard';
import { createRental, syncMine, view } from '@/lib/smspva/rentals';
// Locations de l'utilisateur (semaine / mois), à jour dès l'ouverture : échéance, nouveaux SMS, réponses perdues.
export const GET = guard(async (req, _c, u) => {
  await syncMine(u.uid).catch(() => {});
  const r = await byMerchant('smspva_rentals', u.uid, req, (x: any) => x.kind === 'rent' && !x.archived);
  return Response.json({ ...r, items: r.items.map((x: any) => view(x.id, x)) });
});
// Location : montant réservé sur le solde disponible puis réglé dès que le numéro est livré ; remboursement immédiat en cas d'échec.
const Body = z.object({ ref: REF, country: z.string().regex(/^[A-Za-z0-9_-]{2,12}$/), service: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), dtype: z.enum(['week', 'month']), dcount: z.number().int().min(1).max(12), operator: z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/).optional() });
export const POST = guard(async (req, _c, u) => Response.json(await createRental(u.uid, Body.parse(await req.json()))));
