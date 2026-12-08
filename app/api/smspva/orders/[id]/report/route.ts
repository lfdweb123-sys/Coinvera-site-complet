import { guard, idOf } from '@/lib/smspva/guard';
import { reportUsed } from '@/lib/smspva/orders';
// « Numéro inutilisable » (PUT /activation/blocknumber chez SMSPVA) : le numéro est signalé, l'utilisateur est remboursé.
export const POST = guard(async (_req, ctx, u) => Response.json(await reportUsed(u.uid, await idOf(ctx))));
