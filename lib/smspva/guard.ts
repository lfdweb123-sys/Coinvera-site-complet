import { z } from 'zod';
import { fail, HttpError, requireUser } from '../auth';
import { rateLimit } from '../ratelimit';
import { providerText, smspvaEnabled, SpvError } from './api';
import { publicError } from './orders';
export type U = Awaited<ReturnType<typeof requireUser>>;
// Enveloppe commune des routes /api/smspva : utilisateur marchand authentifié (e-mail vérifié, 2FA), service configuré (SMSPVA_API_KEY), erreurs normalisées.
// Une erreur du prestataire n'est jamais renvoyée telle quelle : l'utilisateur ne voit qu'un code public (voir lib/client.tsx).
export const guard = (fn: (req: Request, ctx: any, u: U) => Promise<Response>) => async (req: Request, ctx: any) => {
  try {
    const u = await requireUser(req); if (u.role !== 'merchant') throw new HttpError(403, 'forbidden');
    if (req.method !== 'GET') await rateLimit('spv_' + u.uid, 60, 60);   // anti-abus : 60 actions / minute / utilisateur
    if (!smspvaEnabled()) throw new HttpError(503, 'smspva_disabled');
    return await fn(req, ctx, u);
  } catch (e) {
    if (e instanceof z.ZodError) return Response.json({ error: 'invalid_request' }, { status: 400 });
    if (e instanceof SpvError) { const [status, error] = publicError(e.code); return Response.json({ error, providerError: providerText(e) || undefined }, { status }); }
    return fail(e);
  }
};
export const idOf = async (ctx: any) => String((await ctx.params).id);
export const REF = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);   // référence unique générée par le navigateur : un double clic ne peut jamais créer deux commandes
