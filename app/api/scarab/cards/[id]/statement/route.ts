import { db } from '@/lib/firebase-admin';
import { guard, idOf } from '@/lib/scarab/http';
import { cardRef, cardTransactions, cardView, ownedCard, refreshCard } from '@/lib/scarab/cards';
import { getCustomer } from '@/lib/scarab/customers';
import { products } from '@/lib/scarab/catalog';
import { scarabSettings } from '@/lib/scarab/settings';
import { rateLimit } from '@/lib/ratelimit';
import { buildStatement, type StatementTx } from '@/lib/statement';
// Relevé PDF d'une carte pro : propriété vérifiée, données relues à la source, toutes les opérations (50 pages de 20 au plus).
export const maxDuration = 60;
export const GET = guard(async (_req, ctx, u) => {
  const id = await idOf(ctx); await ownedCard(u.uid, id); await rateLimit('stmt_' + u.uid, 20, 3600);
  await refreshCard(u.uid, id).catch(() => {});
  const c = (await cardRef(id).get()).data()!, view = cardView(c, await getCustomer(u.uid));
  const txs: StatementTx[] = []; let cursor: string | undefined, truncated = false;
  for (let i = 0; i < 50; i++) { const r = await cardTransactions(u.uid, id, cursor); for (const t of r.transactions) txs.push({ id: t.id, at: t.at ?? null, type: t.type, merchant: t.merchant, status: t.status, amount: Number.isFinite(Number(t.amount)) ? Number(t.amount) : null, direction: t.direction as 'in' | 'out', reason: t.reason, channel: t.channel }); if (!r.next) break; cursor = r.next; if (i === 49) truncated = true; }
  const names = new Map<string, string>(); try { for (const p of await products()) names.set(p.id, p.name); } catch { /* catalogue indisponible */ }
  const m0 = Date.parse(new Date().toISOString().slice(0, 7) + '-01T00:00:00Z'); let top = 0;
  for (const d of (await db.collection('scarab_orders').where('merchantId', '==', u.uid).get()).docs) { const o = d.data(); if (o.kind === 'topup' && o.status === 'confirmed' && o.spCardId === id && (o.createdAtMs ?? 0) >= m0) top += o.amountMinor ?? 0; }
  const now = new Date(), stamp = now.toISOString().replace(/\D/g, '').slice(0, 12), ref = `REL-${id.slice(-6).toUpperCase()}-${stamp}`;
  const pdf = await buildStatement({ kind: 'Virtuals cards pro', reference: ref, generatedAt: now, truncated, holder: view.holderName ?? '', email: u.email,
    card: { id, product: (c.productId && names.get(c.productId)) || 'Virtuals cards pro', last4: view.last4 ?? null, expiry: view.expiry ?? null, status: view.status, issuedAt: view.issuedAt ?? null, balance: view.balance != null ? Number(view.balance) : null, currency: c.currency ?? 'USD',
      billing: view.billing ?? String((await scarabSettings()).billingAddress ?? '') ?? null, topupMonth: top / 100, spentMonth: view.spentMonth != null ? Number(view.spentMonth) : null }, txs });
  return new Response(pdf as BodyInit, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="releve-${ref}.pdf"`, 'Cache-Control': 'no-store' } });
});
