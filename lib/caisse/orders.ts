import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { SAFE_TEXT, hasFeature, ORDER_MAX, ORDER_MIN, customerPays, feeOf, planOf } from './config';
import { caisseSettings, shopRef, subActive, type Shop } from './shop';
import { caisseMethods } from './config';
import { methodView } from '../fiat/methods';
import { maskName } from './mask';
import { onlineViews } from './online';
export const monthKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);
const phoneZ = z.string().trim().max(30).regex(/^[0-9+ ().-]*$/).optional().or(z.literal('').transform(() => undefined));
export const ItemZ = z.object({ name: z.string().trim().min(1).max(80).regex(SAFE_TEXT), price: z.number().int().positive().max(5_000_000), qty: z.number().int().min(1).max(999) });
export const OrderZ = z.object({ customerName: z.string().trim().min(1).max(80).regex(SAFE_TEXT), customerPhone: phoneZ, customerEmail: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)), items: z.array(ItemZ).min(1).max(30), note: z.string().trim().max(200).regex(SAFE_TEXT).optional() });
export const ProductZ = z.object({ name: z.string().trim().min(1).max(80).regex(SAFE_TEXT), price: z.number().int().positive().max(5_000_000), active: z.boolean().optional() });
export type OrderInput = z.infer<typeof OrderZ>;
export const totalOf = (items: { price: number; qty: number }[]) => items.reduce((s, i) => s + i.price * i.qty, 0);
/** Crée une commande. Le total est calculé ICI à partir des lignes ; la limite mensuelle de la formule est vérifiée dans la même transaction que le numéro de commande. */
export async function createOrder(shop: Shop, i: OrderInput, source: 'caisse' | 'catalogue') {
  if (shop.status !== 'active') throw new HttpError(403, 'caisse_suspended'); if (!subActive(shop)) throw new HttpError(source === 'catalogue' ? 409 : 402, source === 'catalogue' ? 'caisse_shop_closed' : 'caisse_subscription_required');
  const total = totalOf(i.items); if (total < ORDER_MIN[shop.cur] || total > ORDER_MAX[shop.cur]) throw new HttpError(400, 'caisse_amount');
  const plan = planOf(shop.plan); const mk = monthKey(); const id = crypto.randomBytes(12).toString('base64url');
  const used = plan?.orders != null ? (await db.collection('caisse_orders').where('shopId', '==', shop.uid).where('monthKey', '==', mk).count().get()).data().count : 0;
  if (plan?.orders != null && used >= plan.orders) throw new HttpError(402, 'caisse_plan_orders');
  const no = await db.runTransaction(async tx => { const s = (await tx.get(shopRef(shop.uid))).data() as Shop; const n = (s.orderSeq ?? 0) + 1; tx.update(shopRef(shop.uid), { orderSeq: n });
    tx.create(db.doc(`caisse_orders/${id}`), { shopId: shop.uid, no: n, cur: shop.cur, customer: { name: i.customerName, phone: i.customerPhone ?? null, email: i.customerEmail ?? null }, items: i.items, total, note: i.note ?? null, status: 'unpaid', source, monthKey: mk, createdAt: Date.now(), reminders: 0, lastReminderAt: 0 }); return n; });
  return { id, no, total };
}
export const orderView = (id: string, o: Record<string, any>) => ({ id, no: o.no, status: o.status, total: o.total, cur: o.cur, customer: o.customer, items: o.items, note: o.note ?? null, source: o.source, createdAt: o.createdAt, paidAt: o.paidAt ?? null, reminders: o.reminders ?? 0 });
export async function listOrders(uid: string) {
  const snap = await db.collection('caisse_orders').where('shopId', '==', uid).limit(1000).get();
  return snap.docs.map(d => orderView(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt);
}
export async function ownedOrder(uid: string, id: string) { if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) throw new HttpError(404, 'not_found'); const o = (await db.doc(`caisse_orders/${id}`).get()).data(); if (!o || o.shopId !== uid) throw new HttpError(404, 'not_found'); return o; }
export async function cancelOrder(uid: string, id: string) {
  await db.runTransaction(async tx => { const r = db.doc(`caisse_orders/${id}`), o = (await tx.get(r)).data(); if (!o || o.shopId !== uid) throw new HttpError(404, 'not_found'); if (o.status === 'paid') throw new HttpError(409, 'caisse_order_paid'); tx.update(r, { status: 'cancelled', cancelledAt: Date.now() }); });
}
/** Vue publique (page de paiement du client) : jamais de données du marchand en dehors de son nom de boutique. */
export async function publicOrder(id: string) {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) throw new HttpError(404, 'not_found'); const o = (await db.doc(`caisse_orders/${id}`).get()).data(); if (!o) throw new HttpError(404, 'not_found');
  const s = (await shopRef(o.shopId).get()).data() as Shop | undefined; if (!s) throw new HttpError(404, 'not_found'); const st = await caisseSettings();
  const pay = customerPays(o.total, st.commissionBps, st.feeBps);
  return { id, shop: { name: s.name, cc: s.cc, brandColor: hasFeature(s.plan, 'brand') && subActive(s) ? s.brandColor ?? null : null }, no: o.no, status: o.status, cur: o.cur, label: o.cur === 'XOF' ? 'FCFA' : 'NGN', total: o.total, fee: pay - o.total, pay, items: o.items, customerName: maskName(o.customer?.name ?? ''), methods: [...caisseMethods(s.cc).filter(m => pay >= m.min && pay <= m.max).map(methodView), ...(await onlineViews(pay, s.cur))], paidAt: o.paidAt ?? null };
}
export { feeOf };
