import { z } from 'zod';
import { guard, idOf, REF } from '@/lib/smspva/guard';
import { reuseOrder } from '@/lib/smspva/orders';
// Rachat du même numéro (POST /activation/repeatnumber chez SMSPVA), au même prix : nouvelle commande, nouveau code.
export const POST = guard(async (req, ctx, u) => Response.json(await reuseOrder(u.uid, await idOf(ctx), z.object({ ref: REF }).parse(await req.json()).ref)));
