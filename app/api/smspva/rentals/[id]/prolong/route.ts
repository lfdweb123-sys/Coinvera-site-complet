import { z } from 'zod';
import { guard, idOf, REF } from '@/lib/smspva/guard';
import { prolongRental } from '@/lib/smspva/rentals';
const Body = z.object({ ref: REF, dtype: z.enum(['week', 'month']), dcount: z.number().int().min(1).max(12) });
export const POST = guard(async (req, ctx, u) => Response.json(await prolongRental(u.uid, await idOf(ctx), Body.parse(await req.json()))));
