import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
import * as act from '@/lib/smspva/activation';
import * as rent from '@/lib/smspva/rental';
import { smspvaEnabled } from '@/lib/smspva/api';
import { markupBps } from '@/lib/smspva/catalog';
// Tableau de bord exploitant : compte SMSPVA (solde, karma), commandes en cours chez SMSPVA (activation et location) et nos commandes par statut.
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const soft = <T,>(f: Promise<T>) => f.catch(() => null);
    const on = smspvaEnabled();
    const [user, providerOrders, rentals, all] = await Promise.all([on ? soft(act.getUserInfo()) : null, on ? soft(act.getOrders()) : null, on ? soft(rent.orders()) : null, db.collection('smspva_orders').limit(2000).get()]);
    const counts: Record<string, number> = {}; const rows = all.docs.map(d => ({ id: d.id, ...d.data() } as any));
    for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
    const ms = (v: any) => v?.toMillis ? v.toMillis() : typeof v === 'number' ? v : 0;
    const recent = rows.sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).slice(0, 50).map(r => ({ id: r.id, merchantId: r.merchantId, kind: r.kind, service: r.serviceName ?? r.service, country: r.country, status: r.status, error: r.error ?? null, chargeUsd: (r.chargeUnits ?? 0) / 1e6, providerPrice: r.providerPrice ?? null, requestedAt: r.requestedAt ?? 0 }));
    return Response.json({ configured: on, markupBps: markupBps(), account: user, providerOrders: providerOrders?.orders ?? null, rentals, counts, recent });
  } catch (e) { return fail(e); }
}
