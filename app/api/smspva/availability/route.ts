import { guard } from '@/lib/smspva/guard';
import { availability, quote } from '@/lib/smspva/catalog';
// Disponibilité EN DIRECT d'un pays pour un service (opérateurs, stock) et prix à payer.
export const GET = guard(async (req) => {
  const q = new URL(req.url).searchParams; const country = (q.get('country') ?? '').toUpperCase(), service = q.get('service') ?? '', operator = q.get('operator') ?? undefined;
  if (!/^[A-Z]{2}$/.test(country) || !/^[A-Za-z0-9_-]{1,40}$/.test(service) || (operator && !/^[A-Za-z0-9_.-]{1,60}$/.test(operator))) return Response.json({ error: 'invalid_request' }, { status: 400 });
  const [a, p] = await Promise.all([availability(country, service), quote(country, service, operator)]);
  return Response.json({ ...a, priceUsd: (p.chargeUnits / 1e6).toFixed(2) });
});
