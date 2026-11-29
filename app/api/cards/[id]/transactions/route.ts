import { guard, idOf } from '@/lib/cards/http';
import { cardTxPage } from '@/lib/cards/cards';
export const GET = guard(async (req, ctx, u) => {
  const id = await idOf(ctx);
  const page = Math.max(1, Math.min(1000, Number(new URL(req.url).searchParams.get('page') ?? 1) || 1));
  return Response.json({ page, transactions: await cardTxPage(u.uid, id, page) });
});
