import { z } from 'zod';
import { guard } from '@/lib/smspva/guard';
import { rentalCatalog, rentalCountries, RENT_LIMITS } from '@/lib/smspva/rentals';
import { HttpError } from '@/lib/auth';
// Sans pays : liste des pays. Avec pays + durée : services louables, opérateurs et prix de vente (marge comprise).
const Q = z.object({ country: z.string().regex(/^[A-Za-z0-9_-]{2,12}$/).optional(), dtype: z.enum(['week', 'month']).default('week'), dcount: z.coerce.number().int().min(1).max(12).default(1) });
export const GET = guard(async req => {
  const u = new URL(req.url); const q = Q.parse(Object.fromEntries(u.searchParams));
  if (q.dcount > RENT_LIMITS[q.dtype]) throw new HttpError(400, 'invalid_request');
  if (!q.country) return Response.json({ countries: await rentalCountries() });
  return Response.json({ services: await rentalCatalog(q.country, q.dtype, q.dcount) });
});
