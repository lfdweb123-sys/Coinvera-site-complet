import { db } from '@/lib/firebase-admin';
import { fromUnits } from '@/lib/money';
import { warn } from '@/lib/log';
import { guard, idOf } from '@/lib/cards/http';
import { cardTxPage, ownedCard } from '@/lib/cards/cards';
import { FEE_LABEL, type FeeKind } from '@/lib/cards/fees';
// Opérations d'une carte : celles lues chez l'émetteur (paiements, remboursements, rechargements…) + celles tenues par Coinvera (émission, recharges, frais refacturés),
// pour que l'historique ne soit jamais vide alors que la carte a été créée et rechargée. Les opérations Coinvera sont ajoutées sur la première page.
export const GET = guard(async (req, ctx, u) => {
  const id = await idOf(ctx); await ownedCard(u.uid, id);
  const page = Math.max(1, Math.min(1000, Number(new URL(req.url).searchParams.get('page') ?? 1) || 1));
  let provider: Awaited<ReturnType<typeof cardTxPage>> = [], providerError: string | null = null;
  try { provider = await cardTxPage(u.uid, id, page); } catch (e) { providerError = (e as Error).message; warn('cards.tx_provider_failed', { cardId: id, message: providerError }); }
  const own: { id: string; at: string; amount: string; currency: string; merchant: null; type: string; direction: 'in' | 'out'; status: 'ok' | 'failed' | 'processing'; source: 'coinvera' }[] = [];
  if (page === 1) {
    const iso = (ms: number) => new Date(ms).toISOString();
    for (const d of (await db.collection('card_orders').where('merchantId', '==', u.uid).get()).docs) { const o = d.data(); if (Number(o.ciCardId ?? o.cardId) !== id || o.status === 'failed') continue;
      own.push({ id: 'o_' + d.id, at: iso(o.createdAtMs ?? Date.now()), amount: fromUnits(o.chargeUnits ?? 0), currency: 'USD', merchant: null, type: o.kind === 'issue' ? 'Émission de la carte' : 'Rechargement', direction: 'out', status: o.status === 'confirmed' ? 'ok' : 'processing', source: 'coinvera' }); }
    for (const d of (await db.collection('card_fees').where('merchantId', '==', u.uid).get()).docs) { const f = d.data(); if (Number(f.cardId) !== id) continue;
      own.push({ id: 'f_' + d.id, at: iso(f.createdAt ?? Date.now()), amount: fromUnits(f.amountUnits ?? 0), currency: 'USD', merchant: null, type: FEE_LABEL[f.kind as FeeKind] ?? 'Frais de carte', direction: 'out', status: f.status === 'paid' ? 'ok' : 'processing', source: 'coinvera' }); }
  }
  const transactions = [...provider, ...own].sort((a, b) => Date.parse(String(b.at ?? '')) - Date.parse(String(a.at ?? '')) || 0);
  return Response.json({ page, transactions, providerError });
});
