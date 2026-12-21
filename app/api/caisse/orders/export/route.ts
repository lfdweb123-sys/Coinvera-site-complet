import { db } from '@/lib/firebase-admin';
import { requireFeature, guard } from '@/lib/caisse/shop';
import { rateLimit } from '@/lib/ratelimit';
// Export des commandes (formules Pro et Business) : CSV lisible par Excel (séparateur « ; », UTF-8 avec BOM). Les cellules commençant par = + - @ sont neutralisées (injection de formules).
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const STATUS: Record<string, string> = { paid: 'Payée', unpaid: 'À payer', cancelled: 'Annulée' };
export const GET = guard(async req => {
  const a = await requireFeature(req, 'export'); await rateLimit('csexp_' + a.uid, 10, 3600);
  const rows = (await db.collection('caisse_orders').where('shopId', '==', a.uid).limit(5000).get()).docs.map(d => d.data()).sort((x, y) => x.createdAt - y.createdAt);
  const head = ['Numéro', 'Date', 'Client', 'Téléphone', 'E-mail', 'Articles', 'Total', 'Devise', 'Statut', 'Payée le'];
  const iso = (t?: number) => t ? new Date(t).toISOString().replace('T', ' ').slice(0, 16) : '';
  const lines = [head, ...rows.map(o => [o.no, iso(o.createdAt), o.customer?.name, o.customer?.phone, o.customer?.email, (o.items ?? []).map((i: any) => `${i.qty} x ${i.name}`).join(' | '), o.total, a.shop.cur === 'XOF' ? 'FCFA' : 'NGN', STATUS[o.status] ?? o.status, iso(o.paidAt)])].map(r => r.map(cell).join(';')).join('\r\n');
  return new Response('\uFEFF' + lines, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="commandes.csv"', 'Cache-Control': 'no-store' } });
});
