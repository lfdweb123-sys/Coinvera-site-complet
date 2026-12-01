import { guard } from '@/lib/scarab/http';
import { db } from '@/lib/firebase-admin';
import { reserveState } from '@/lib/scarab/reserve';
// État de la réserve de sécurité de l'utilisateur connecté (montants en dollars) et ancienneté du solde négatif s'il y en a un.
export const GET = guard(async (_req, _ctx, u) => {
  const r = await reserveState(u.uid), d = r.negative ? (await db.doc(`scarab_debts/${u.uid}`).get()).data() : null;
  const has = !(await db.collection('scarab_cards').where('merchantId', '==', u.uid).limit(1).get()).empty;
  return Response.json({ ok: r.ok, hasCards: has, negative: r.negative, balance: r.spendable / 1e6, needed: r.needed / 1e6, missing: r.missing / 1e6, debt: r.debt / 1e6, debtDays: d ? Math.floor((Date.now() - Number(d.since)) / 86_400_000) : null }, { headers: { 'Cache-Control': 'no-store' } });
}, { allowDisabled: true });
