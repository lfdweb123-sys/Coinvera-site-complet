import { guard, idOf } from '@/lib/scarab/http';
import { depositsOf } from '@/lib/bank';
// Virements reçus sur un compte du demandeur (propriété vérifiée avant tout appel).
export const GET = guard(async (_r, ctx, u) => Response.json({ deposits: await depositsOf(u.uid, await idOf(ctx)) }, { headers: { 'Cache-Control': 'no-store' } }), { allowDisabled: true });
