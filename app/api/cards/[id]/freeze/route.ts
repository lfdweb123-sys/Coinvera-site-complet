import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { guard, idOf } from '@/lib/cards/http';
import { ci } from '@/lib/cards/cryptoinfra';
import { ownedCard, syncCards } from '@/lib/cards/cards';
import { requireHolder } from '@/lib/cards/holder';
import { collectDue, dueOf } from '@/lib/cards/fees';
export const POST = guard(async (req, ctx, u) => {
  await rateLimit('cardfreeze_' + u.uid, 60, 3600); const id = await idOf(ctx); const { action } = z.object({ action: z.enum(['freeze', 'unfreeze']) }).parse(await req.json());
  const c = await ownedCard(u.uid, id); const h = await requireHolder(u.uid); const ref = db.doc(`card_items/${id}`);
  // Carte bloquée pour frais impayés : débloquée seulement quand tout est réglé (le cron le fait aussi tout seul). Le déblocage est gratuit.
  if (action === 'unfreeze' && c.feeBlockedAt) { await collectDue(u.uid).catch(() => {}); if ((await dueOf(u.uid)).count) throw new HttpError(409, 'card_blocked_for_fees'); await ref.set({ feeBlockedAt: null }, { merge: true }); }
  await ci('POST', `/v1/cards/${id}/${action}`, { body: { user_id: h.externalId } });
  await ref.set({ userFrozen: action === 'freeze' }, { merge: true });
  await syncCards(u.uid).catch(() => {}); return Response.json({ ok: true });
});
