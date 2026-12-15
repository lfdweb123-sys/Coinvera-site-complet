import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { guard, idOf } from '@/lib/cards/http';
import { ci } from '@/lib/cards/cryptoinfra';
import { ownedCard, syncCards } from '@/lib/cards/cards';
import { requireHolder } from '@/lib/cards/holder';
import { chargeUnblock, collectDue, dueOf, refundFee } from '@/lib/cards/fees';
export const POST = guard(async (req, ctx, u) => {
  await rateLimit('cardfreeze_' + u.uid, 60, 3600); const id = await idOf(ctx); const { action } = z.object({ action: z.enum(['freeze', 'unfreeze']) }).parse(await req.json());
  const c = await ownedCard(u.uid, id); const h = await requireHolder(u.uid); const ref = db.doc(`card_items/${id}`);
  let feeKey: string | null = null;
  if (action === 'unfreeze') {
    // Carte bloquée pour frais impayés : débloquée seulement quand tout est réglé (le cron le fait aussi tout seul).
    if (c.feeBlockedAt) { await collectDue(u.uid).catch(() => {}); if ((await dueOf(u.uid)).count) throw new HttpError(409, 'card_blocked_for_fees'); await ref.set({ feeBlockedAt: null }, { merge: true }); }
    // Carte bloquée par l'émetteur (refus répétés…) : 2 $ de déblocage chez CryptoInfra, refacturés avant l'action. Une carte simplement gelée par l'utilisateur est gratuite.
    else if (['suspended', 'blocked'].includes(String(c.status)) || (c.status === 'frozen' && !c.userFrozen)) feeKey = await chargeUnblock(u.uid, id, String(Date.now()));
  }
  try { await ci('POST', `/v1/cards/${id}/${action}`, { body: { user_id: h.externalId } }); }
  catch (e) { if (feeKey) await refundFee(feeKey).catch(() => {}); throw e; }   // action refusée : les frais de déblocage sont rendus
  await ref.set({ userFrozen: action === 'freeze' }, { merge: true });
  await syncCards(u.uid).catch(() => {}); return Response.json({ ok: true, unblockFeeCharged: !!feeKey });
});
