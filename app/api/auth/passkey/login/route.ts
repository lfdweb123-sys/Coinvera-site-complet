import { z } from 'zod';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { adminAuth, db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { fromB64u, origins, rpID, takeChallenge } from '@/lib/passkey';
import { info, warn } from '@/lib/log';
import { ipOf, rateLimit } from '@/lib/ratelimit';
const Body = z.object({ challengeId: z.string().min(10).max(64), response: z.object({ id: z.string().min(1).max(1500) }).passthrough() });
// Vérifie la signature du téléphone puis délivre un jeton de connexion Firebase POUR LE MÊME COMPTE : la suite (double authentification, compte actif, session) est contrôlée comme pour un mot de passe.
export async function POST(req: Request) {
  try { await rateLimit('pkli_' + ipOf(req), 20, 600);
    const b = Body.parse(await req.json()), challenge = await takeChallenge(b.challengeId, 'login');
    const ref = db.doc(`passkeys/${b.response.id}`), k = (await ref.get()).data(); if (!k) { warn('passkey.login_unknown'); throw new HttpError(401, 'passkey_unknown'); }
    const v = await verifyAuthenticationResponse({ response: b.response as any, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rpID(), requireUserVerification: true,
      credential: { id: b.response.id, publicKey: fromB64u(k.publicKey), counter: k.counter ?? 0, transports: k.transports } }).catch(e => { warn('passkey.login_invalid', { uid: k.uid, message: (e as Error).message }); throw new HttpError(401, 'passkey_invalid'); });
    if (!v.verified) throw new HttpError(401, 'passkey_invalid');
    const user = await adminAuth.getUser(k.uid).catch(() => null); if (!user || user.disabled) throw new HttpError(403, 'account_disabled');
    await ref.update({ counter: v.authenticationInfo.newCounter, lastUsedAt: Date.now() });
    info('passkey.login', { uid: k.uid });
    return Response.json({ token: await adminAuth.createCustomToken(k.uid) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
