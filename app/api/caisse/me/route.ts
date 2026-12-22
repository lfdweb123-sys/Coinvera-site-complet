import { requireCaisseUser, shopView, guard } from '@/lib/caisse/shop';
import { COUNTRIES, PLANS } from '@/lib/caisse/config';
import { vapidPublic } from '@/lib/caisse/push';
import { caisseSettings } from '@/lib/caisse/shop';
import { waPrice } from '@/lib/caisse/wa';
export const GET = guard(async req => {
  const a = await requireCaisseUser(req, { mfa: false }); if (!a.mfaOk) return Response.json({ mfaRequired: true });   // aucune donnée avant le code
  const st = await caisseSettings();
  // Prix d'un message WhatsApp dans la monnaie de la boutique (null si le taux de change est momentanément indisponible).
  const wa = a.shop && !a.shop.tester ? await Promise.all([waPrice(a.shop.cur, 'cod'), waPrice(a.shop.cur, 'cart')]).then(([order, reminder]) => ({ order, reminder })).catch(() => null) : null;
  return Response.json({ twoFactor: { on: a.mfa.on, source: a.mfa.source }, waPrice: wa, email: a.email, emailVerified: a.emailVerified, shop: a.shop ? shopView(a.shop, a.emailVerified) : null, countries: COUNTRIES, plans: PLANS, commissionBps: st.commissionBps, vapid: vapidPublic() });
});
