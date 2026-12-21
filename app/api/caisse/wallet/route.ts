import { db } from '@/lib/firebase-admin';
import { requireShop, shopView, guard } from '@/lib/caisse/shop';
import { listWithdrawals, payoutMethods } from '@/lib/caisse/withdraw';
import { caisseSettings } from '@/lib/caisse/shop';
import { WITHDRAW_MIN } from '@/lib/caisse/config';
// Le portefeuille reste lisible même si l'abonnement a expiré : l'argent du marchand n'est jamais retenu.
export const GET = guard(async req => {
  const a = await requireShop(req); const l = (await db.collection('caisse_ledger').where('shopId', '==', a.uid).limit(300).get()).docs.map(d => { const x = d.data(); return { id: d.id, kind: x.kind, delta: x.delta, after: x.balanceAfter ?? null, at: x.at, orderNo: x.orderNo ?? null, plan: x.plan ?? null }; }).sort((p, q) => q.at - p.at).slice(0, 100);
  return Response.json({ shop: shopView(a.shop, a.emailVerified), min: WITHDRAW_MIN[a.shop.cur], withdrawFeeBps: (await caisseSettings()).withdrawFeeBps, payoutMethods: payoutMethods(a.shop.cc).map(m => ({ id: m.id, label: m.label, min: m.min, max: m.max ?? null })), ledger: l, withdrawals: await listWithdrawals(a.uid) });
});
