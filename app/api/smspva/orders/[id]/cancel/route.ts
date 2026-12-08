import { guard, idOf } from '@/lib/smspva/guard';
import { cancelOrder } from '@/lib/smspva/orders';
// Annulation (PUT /activation/cancelorder chez SMSPVA) : remboursement immédiat ; sans effet si le code est déjà arrivé.
export const POST = guard(async (_req, ctx, u) => Response.json(await cancelOrder(u.uid, await idOf(ctx))));
