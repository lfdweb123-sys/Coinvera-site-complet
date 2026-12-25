import { guard, idOf } from '@/lib/cards/http';
import { cardDetails, cardTxPage, ownedCard } from '@/lib/cards/cards';
import { productOf } from '@/lib/cards/catalog';
import { getHolder } from '@/lib/cards/holder';
import { buyerName } from '@/lib/buyer';
import { rateLimit } from '@/lib/ratelimit';
import { buildStatement, type StatementTx } from '@/lib/statement';
// Relevé PDF d'une carte standard : propriété vérifiée, données relues chez le prestataire, toutes les opérations (50 pages de 20 au plus).
export const maxDuration = 60;
const STD: Record<string, string> = { issuing: 'pending', closed: 'terminated', suspended: 'frozen' };
export const GET = guard(async (_req, ctx, u) => {
  const id = await idOf(ctx); const item = await ownedCard(u.uid, id); await rateLimit('stmt_' + u.uid, 20, 3600);
  const d = await cardDetails(u.uid, id);
  const txs: StatementTx[] = []; let truncated = false;
  for (let page = 1; page <= 50; page++) { const r = await cardTxPage(u.uid, id, page); for (const t of r) txs.push({ id: String(t.id), at: t.at ?? null, type: t.type, merchant: t.merchant ?? null, status: t.status, amount: t.amount != null && Number.isFinite(Number(t.amount)) ? Number(t.amount) : null, direction: t.direction }); if (r.length < 20) break; if (page === 50) truncated = true; }
  let title = 'Carte virtuelle'; try { title = (await productOf(String(item.productCode))).title ?? title; } catch { /* catalogue indisponible */ }
  const now = new Date(), stamp = now.toISOString().replace(/\D/g, '').slice(0, 12), ref = `REL-${String(id).slice(-6).toUpperCase()}-${stamp}`;
  const status = d.status ?? item.status ?? 'active';
  const identity = await getHolder(u.uid), identityName = [identity?.firstName, identity?.lastName].map(x => String(x ?? '').trim()).filter(Boolean).join(' ');
  const holder = String(d.nameOnCard ?? item.nameOnCard ?? '').trim() || identityName || await buyerName(u.uid) || 'Titulaire du compte Coinvera';
  const pdf = await buildStatement({ kind: 'Carte virtuelle standard', reference: ref, generatedAt: now, truncated, holder, email: u.email,
    card: { id: String(id), product: title, last4: d.last4 ?? item.last4 ?? null, expiry: d.expire ?? item.expire ?? null, status: STD[status] ?? status, issuedAt: item.issuedAt ?? null, balance: d.balance != null && Number.isFinite(Number(d.balance)) ? Number(d.balance) : null, currency: 'USD' }, txs });
  return new Response(pdf as BodyInit, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="releve-${ref}.pdf"`, 'Cache-Control': 'no-store' } });
});
