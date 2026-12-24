import { notifyShop } from '@/lib/caisse/push';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin, HttpError } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { resolveWithdrawal } from '@/lib/caisse/withdraw';
import { caisseSettings } from '@/lib/caisse/shop';
import { COST_KEYS, MIN_COMMISSION_BPS, costMax, type Costs } from '@/lib/caisse/config';
// Administration de la caisse : retraits à verser, boutiques (suspension), commission payée par les clients. Toute décision est journalisée.
export async function GET(req: Request) {
  try { await requireAdmin(req);
    const [w, s] = await Promise.all([db.collection('caisse_withdrawals').limit(300).get(), db.collection('caisse_shops').limit(500).get()]);
    return Response.json({ settings: await caisseSettings(),
      withdrawals: w.docs.map(d => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.createdAt - a.createdAt),
      shops: s.docs.map(d => { const x = d.data(); return { uid: d.id, name: x.name, email: x.email, cc: x.cc, plan: x.plan, subUntil: x.subUntil, balance: x.balance, cur: x.cur, status: x.status, createdAt: x.createdAt }; }).sort((a, b) => b.createdAt - a.createdAt) });
  } catch (e) { return fail(e); }
}
const B = z.discriminatedUnion('action', [
  z.object({ action: z.literal('withdrawal'), id: z.string().max(40), decision: z.enum(['paid', 'reject']), note: z.string().max(200).optional() }),
  z.object({ action: z.literal('suspend'), uid: z.string().max(128), suspended: z.boolean() }),
  z.object({ action: z.literal('withdrawfee'), bps: z.number().int().min(0).max(2000) }),
  z.object({ action: z.literal('commission'), bps: z.number().int().min(MIN_COMMISSION_BPS).max(2000) }),
  z.object({ action: z.literal('costs'), costs: z.object(Object.fromEntries(COST_KEYS.map(k => [k, z.number().int().min(0).max(costMax(k))])) as Record<keyof Costs, z.ZodNumber>) }),
]);
export async function POST(req: Request) {
  try { const a = await requireAdmin(req); const b = B.parse(await req.json());
    if (b.action === 'withdrawal') await resolveWithdrawal(a.uid, b.id, b.decision, b.note);
    else if (b.action === 'suspend') { const r = db.doc(`caisse_shops/${b.uid}`); if (!(await r.get()).exists) throw new HttpError(404, 'not_found'); await r.update({ status: b.suspended ? 'suspended' : 'active' }); await notifyShop(b.uid, { title: b.suspended ? 'Boutique suspendue' : 'Boutique réactivée', body: b.suspended ? 'Votre boutique est suspendue. Contactez le support.' : 'Votre boutique est de nouveau active.' }); await audit(a.uid, 'caisse.shop_' + (b.suspended ? 'suspended' : 'restored'), { uid: b.uid }); }
    else if (b.action === 'withdrawfee') { await db.doc('caisse_settings/config').set({ withdrawFeeBps: b.bps }, { merge: true }); await audit(a.uid, 'caisse.withdraw_fee', { bps: b.bps }); }
    else if (b.action === 'costs') { await db.doc('caisse_settings/config').set({ costs: b.costs }, { merge: true }); await audit(a.uid, 'caisse.costs', b.costs); }
    else { await db.doc('caisse_settings/config').set({ commissionBps: b.bps }, { merge: true }); await audit(a.uid, 'caisse.commission', { bps: b.bps }); }
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
