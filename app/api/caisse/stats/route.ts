import { db } from '@/lib/firebase-admin';
import { requireFeature, guard } from '@/lib/caisse/shop';
// Statistiques (formules Pro et Business) : calculées à la demande à partir des commandes de la boutique, sur 30 jours.
export const GET = guard(async req => {
  const a = await requireFeature(req, 'stats'); const docs = (await db.collection('caisse_orders').where('shopId', '==', a.uid).limit(2000).get()).docs.map(d => d.data());
  const now = Date.now(), DAY = 86400_000, since = now - 30 * DAY; const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const series: Record<string, number> = {}; for (let i = 29; i >= 0; i--) series[day(now - i * DAY)] = 0;
  const paid = docs.filter(o => o.status === 'paid'), recent = docs.filter(o => o.createdAt >= since), recentPaid = paid.filter(o => (o.paidAt ?? 0) >= since);
  for (const o of recentPaid) { const k = day(o.paidAt); if (k in series) series[k] += o.total; }
  const prod = new Map<string, { name: string; qty: number; total: number }>(); for (const o of recentPaid) for (const i of o.items ?? []) { const p = prod.get(i.name) ?? { name: i.name, qty: 0, total: 0 }; p.qty += i.qty; p.total += i.price * i.qty; prod.set(i.name, p); }
  const cust = new Map<string, { name: string; orders: number; total: number }>(); for (const o of recentPaid) { const k = (o.customer?.phone || o.customer?.name || '?').toLowerCase(); const c = cust.get(k) ?? { name: o.customer?.name ?? '?', orders: 0, total: 0 }; c.orders++; c.total += o.total; cust.set(k, c); }
  const revenue = recentPaid.reduce((s, o) => s + o.total, 0), created = recent.filter(o => o.status !== 'cancelled').length;
  return Response.json({ revenue, orders: recentPaid.length, avg: recentPaid.length ? Math.round(revenue / recentPaid.length) : 0, conversion: created ? Math.round((recent.filter(o => o.status === 'paid').length / created) * 100) : 0, unpaid: docs.filter(o => o.status === 'unpaid').reduce((s, o) => s + o.total, 0), series: Object.entries(series).map(([d, v]) => ({ d, v })), top: [...prod.values()].sort((x, y) => y.total - x.total).slice(0, 5), customers: [...cust.values()].sort((x, y) => y.total - x.total).slice(0, 5) });
});
