import { guard } from '@/lib/smspva/guard';
import { listCountries, listServices } from '@/lib/smspva/catalog';
// Services (sans paramètre) ou pays d'un service (?service=opt20) avec le prix vendu, marge comprise. ?voice=1|2 : caller-ID / appel vocal.
export const GET = guard(async (req) => {
  const q = new URL(req.url).searchParams; const v = Number(q.get('voice') ?? 0); const voice = (v === 1 || v === 2 ? v : 0) as 0 | 1 | 2; const service = q.get('service');
  if (service && /^[A-Za-z0-9_-]{1,40}$/.test(service)) return Response.json({ service, countries: await listCountries(service, voice) });
  return Response.json({ services: await listServices(voice) });
});
