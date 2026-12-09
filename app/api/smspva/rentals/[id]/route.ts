import { guard, idOf } from '@/lib/smspva/guard';
import { getRental, refreshSms } from '@/lib/smspva/rentals';
// Une location. ?sms=1 relit les SMS chez SMSPVA.
export const GET = guard(async (req, ctx, u) => {
  const id = await idOf(ctx);
  return Response.json(new URL(req.url).searchParams.get('sms') ? await refreshSms(u.uid, id) : await getRental(u.uid, id));
});
