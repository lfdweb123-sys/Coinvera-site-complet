import { guard, idOf } from '@/lib/smspva/guard';
import { getOrder } from '@/lib/smspva/orders';
// Relit la commande chez SMSPVA (code reçu, fermée, expirée…) et en tire les conséquences comptables avant de répondre.
export const GET = guard(async (_req, ctx, u) => Response.json(await getOrder(u.uid, await idOf(ctx))));
