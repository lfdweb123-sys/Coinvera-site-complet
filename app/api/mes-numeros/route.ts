import { fail, HttpError, requireUser } from '@/lib/auth';
import { listMyNumbers } from '@/lib/mes-numeros';
// Tous les numéros de l'utilisateur connecté (jamais ceux d'un autre), tous fournisseurs confondus.
export async function GET(req: Request) {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden');
    const items = await listMyNumbers(u.uid); const url = new URL(req.url); const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 20)), page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const src = url.searchParams.get('source'), st = url.searchParams.get('status'); const f = items.filter(i => (!src || i.source === src) && (!st || i.status === st));
    return Response.json({ items: f.slice((page - 1) * size, page * size), total: f.length, page, size, counts: { all: items.length, active: items.filter(i => i.status === 'active').length } });
  } catch (e) { return fail(e); }
}
