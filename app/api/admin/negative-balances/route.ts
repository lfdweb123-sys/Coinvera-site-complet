import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
// Utilisateurs dont le solde disponible est négatif (frais de refus de paiement avancés par Coinvera) : montant dû, ancienneté, relances envoyées, cartes pro gelées.
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const neg = (await db.collection('balances').where('available', '<', 0).limit(500).get()).docs;
    const rows = await Promise.all(neg.map(async d => {
      const b = d.data(), [m, debt, cards] = await Promise.all([db.doc(`merchants/${d.id}`).get(), db.doc(`scarab_debts/${d.id}`).get(), db.collection('scarab_cards').where('merchantId', '==', d.id).get()]);
      const dd = debt.data(), live = cards.docs.map(c => c.data()).filter(c => ['active', 'frozen'].includes(String(c.status)));
      return { uid: d.id, email: m.data()?.email ?? null, name: m.data()?.fullName ?? null, owed: -(Number(b.available) || 0) / 1e6, credit: Math.max(0, Number(b.scarab_credit) || 0) / 1e6,
        since: dd?.since ?? null, days: dd?.since ? Math.floor((Date.now() - Number(dd.since)) / 86_400_000) : null, reminders: (dd?.sent ?? []) as number[], cards: live.length, frozen: live.filter(c => c.status === 'frozen').length };
    }));
    rows.sort((a, b) => b.owed - a.owed);
    return Response.json({ total: rows.reduce((a, r) => a + r.owed, 0), count: rows.length, rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
