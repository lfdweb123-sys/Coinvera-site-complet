import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { checkPay, startPay } from '@/lib/caisse/pay';
import { customerPays } from '@/lib/caisse/config';
import { caisseSettings, type Shop } from '@/lib/caisse/shop';
// Paiement d'une commande par le CLIENT, sans compte : l'identifiant (aléatoire, 96 bits) de la commande fait office de lien privé. Le montant est RECALCULÉ ici : il ne vient jamais du navigateur.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = (await ctx.params).id; if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) throw new HttpError(404, 'not_found');
    const ip = ipOf(req); await rateLimit('cspay_' + ip, 20, 600); await rateLimit('cspayo_' + id, 12, 600);
    const b = z.object({ methodId: z.string().max(40), phone: z.string().trim().max(20).optional(), otp: z.string().max(10).optional(), bankCode: z.string().max(12).optional(), email: z.string().trim().max(120).optional(), city: z.string().trim().max(60).optional(), zip: z.string().trim().max(12).optional() }).parse(await req.json());
    const o = (await db.doc(`caisse_orders/${id}`).get()).data(); if (!o) throw new HttpError(404, 'not_found'); if (o.status === 'paid') throw new HttpError(409, 'caisse_order_paid'); if (o.status === 'cancelled') throw new HttpError(409, 'caisse_order_closed');
    const shop = { ...((await db.doc(`caisse_shops/${o.shopId}`).get()).data() as Shop), uid: o.shopId }; const st = await caisseSettings(); const pay = customerPays(o.total, st.commissionBps, st.feeBps);
    return Response.json(await startPay({ kind: 'order', shop, targetId: id, methodId: b.methodId, phone: b.phone, otp: b.otp, bankCode: b.bankCode, city: b.city, zip: b.zip, payerName: o.customer?.name ?? 'Client', payerEmail: b.email || o.customer?.email || undefined, amount: pay, credit: o.total }), { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const id = (await ctx.params).id; const pid = new URL(req.url).searchParams.get('pay') ?? ''; if (!/^[A-Za-z0-9]{10,40}$/.test(pid)) throw new HttpError(404, 'not_found'); await rateLimit('cspayc_' + ipOf(req), 120, 60); return Response.json(await checkPay(pid, { targetId: id })); } catch (e) { return fail(e); }
}
