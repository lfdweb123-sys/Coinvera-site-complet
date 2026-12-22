import { requireShop, guard } from '@/lib/caisse/shop';
import { planPrice, priceViews } from '@/lib/caisse/pay';
import { PLANS } from '@/lib/caisse/config';
// Formules et prix dans la monnaie de la boutique (taux du jour). Un prix indisponible (taux) ne bloque pas la page : il est simplement absent.
export const GET = guard(async req => {
  const a = await requireShop(req); const out = [];
  for (const p of PLANS) { let local: number | null = null; try { local = (await planPrice(a.shop, p.id)).local; } catch { /* taux indisponible */ } out.push({ ...p, local, methods: local ? await priceViews(a.shop.cc, a.shop.cur, { usd: p.usd }) : [] }); }
  return Response.json({ plans: out, label: a.shop.cur === 'XOF' ? 'FCFA' : 'NGN', current: a.shop.plan, subUntil: a.shop.subUntil });
});
