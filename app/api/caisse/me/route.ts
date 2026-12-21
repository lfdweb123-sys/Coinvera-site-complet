import { requireCaisseUser, shopView, guard } from '@/lib/caisse/shop';
import { COUNTRIES, PLANS } from '@/lib/caisse/config';
import { vapidPublic } from '@/lib/caisse/push';
import { caisseSettings } from '@/lib/caisse/shop';
export const GET = guard(async req => {
  const a = await requireCaisseUser(req); const st = await caisseSettings();
  return Response.json({ email: a.email, emailVerified: a.emailVerified, shop: a.shop ? shopView(a.shop, a.emailVerified) : null, countries: COUNTRIES, plans: PLANS, commissionBps: st.commissionBps, vapid: vapidPublic() });
});
