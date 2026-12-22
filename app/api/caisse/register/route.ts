import { SAFE_TEXT } from '@/lib/caisse/config';
import { z } from 'zod';
import { requireCaisseUser, createShop, shopView, guard } from '@/lib/caisse/shop';
import { rateLimit, ipOf } from '@/lib/ratelimit';
import { info } from '@/lib/log';
import { HttpError } from '@/lib/auth';
import { requireTurnstile } from '@/lib/turnstile';
const B = z.object({ name: z.string().trim().min(2).max(60).regex(SAFE_TEXT), cc: z.string().length(2), phone: z.string().trim().min(6).max(20).regex(SAFE_TEXT), turnstileToken: z.string().max(2048).optional() });
// Création de la boutique : réservée aux pays pris en charge par FeexPay (COUNTRIES). Le profil est créé juste après l'inscription Firebase, donc le nettoyage des comptes fantômes ne le supprime pas.
export const POST = guard(async req => {
  const a = await requireCaisseUser(req); await rateLimit('csreg_' + ipOf(req), 10, 3600); const b = B.parse(await req.json());
  await requireTurnstile(b.turnstileToken, ipOf(req), HttpError);   // vérification anti-robot (quand Turnstile est configuré)
  const s = await createShop(a, { name: b.name, cc: b.cc.toUpperCase(), phone: b.phone }); info('caisse.shop_created', { uid: a.uid, cc: s.cc });
  return Response.json({ shop: shopView(s, a.emailVerified) }, { status: 201 });
});
