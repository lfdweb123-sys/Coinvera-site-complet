// Mouvements du solde liés aux services internationaux, pour le client connecté uniquement.
import { fail, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { rateLimit } from '@/lib/ratelimit';
import { entryLabel } from '@/lib/ledger-labels';
const PREFIX = /^(tv|subs|formation|translate|exchange)_/;
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit(`svt_${u.uid}`, 30, 60);
    const docs = (await db.collection('ledger_entries').where('merchantId', '==', u.uid).get()).docs;
    const rows = docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(x => PREFIX.test(x.type)).map(x => {
      const units = (x.lines as { account: string; dir: string; amount: number }[]).filter(l => l.account === `merchant:${u.uid}:available`).reduce((a, l) => a + (l.dir === 'credit' ? l.amount : -l.amount), 0);
      return { id: x.id, label: entryLabel(x.type), units, atMs: x.createdAt?.toMillis?.() ?? 0 };
    }).filter(x => x.units !== 0).sort((a, b) => b.atMs - a.atMs).slice(0, 200);
    return Response.json({ rows });
  } catch (e) { return fail(e); }
}
