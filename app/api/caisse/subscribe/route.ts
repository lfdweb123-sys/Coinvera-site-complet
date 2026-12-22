import { z } from 'zod';
import { requireShop, guard } from '@/lib/caisse/shop';
import { planPrice, startPay } from '@/lib/caisse/pay';
import { rateLimit } from '@/lib/ratelimit';
// Le marchand paie son abonnement par mobile money (FeexPay). L'abonnement s'active quand FeexPay confirme (relecture du statut), jamais sur la simple demande.
export const POST = guard(async req => {
  const a = await requireShop(req, { verified: true }); await rateLimit('cssub_' + a.uid, 10, 3600);
  const b = z.object({ planId: z.enum(['essentiel', 'pro', 'business']), methodId: z.string().max(40), phone: z.string().trim().max(20).optional(), otp: z.string().max(10).optional(), bankCode: z.string().max(12).optional(), city: z.string().trim().max(60).optional(), zip: z.string().trim().max(12).optional() }).parse(await req.json());
  const { plan } = await planPrice(a.shop, b.planId);
  return Response.json(await startPay({ kind: 'sub', shop: a.shop, targetId: a.uid + '_' + plan.id, methodId: b.methodId, phone: b.phone, otp: b.otp, bankCode: b.bankCode, city: b.city, zip: b.zip, payerName: a.shop.name, payerEmail: a.email, net: { usd: plan.usd }, credit: 0, meta: { plan: plan.id } }), { status: 201 });
});
