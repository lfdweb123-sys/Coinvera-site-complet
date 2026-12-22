import { requireShop, guard } from '@/lib/caisse/shop';
import { planPrice } from '@/lib/caisse/pay';
import { PLANS, caisseMethods } from '@/lib/caisse/config';
import { methodView } from '@/lib/fiat/methods';
import { onlineViews } from '@/lib/caisse/online';
// Formules et prix dans la monnaie de la boutique (taux du jour). Un prix indisponible (taux) ne bloque pas la page : il est simplement absent.
export const GET = guard(async req => {
  const a = await requireShop(req); const out = [];
  for (const p of PLANS) { let local: number | null = null; try { local = (await planPrice(a.shop, p.id)).local; } catch { /* taux indisponible */ } out.push({ ...p, local, online: local ? await onlineViews(local, a.shop.cur) : [] }); }
  return Response.json({ plans: out, label: a.shop.cur === 'XOF' ? 'FCFA' : 'NGN', methods: caisseMethods(a.shop.cc).map(methodView), current: a.shop.plan, subUntil: a.shop.subUntil });
});
