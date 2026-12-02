import { z } from 'zod';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { fromB64u, origins, rpID, takeChallenge } from '@/lib/passkey';
import { info, warn } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
const Body = z.object({ challengeId: z.string().min(10).max(64), response: z.object({ id: z.string().min(1).max(1500) }).passthrough() });
// Vérifie la signature d'un appareil du compte connecté puis ouvre une fenêtre de 5 minutes pour les actions sensibles.
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkcf_' + u.uid, 30, 3600);
    const b = Body.parse(await req.json()), challenge = await takeChallenge(b.challengeId, 'confirm', u.uid);
    const ref = db.doc(`passkeys/${b.response.id}`), k = (await ref.get()).data(); if (!k || k.uid !== u.uid) { warn('passkey.confirm_unknown', { uid: u.uid }); throw new HttpError(401, 'passkey_unknown'); }
    const v = await verifyAuthenticationResponse({ response: b.response as any, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rpID(), requireUserVerification: true,
      credential: { id: b.response.id, publicKey: fromB64u(k.publicKey), counter: k.counter ?? 0, transports: k.transports } }).catch(e => { warn('passkey.confirm_invalid', { uid: u.uid, message: (e as Error).message }); throw new HttpError(400, 'passkey_invalid'); });
    if (!v.verified) throw new HttpError(400, 'passkey_invalid');
    await ref.update({ counter: v.authenticationInfo.newCounter, lastUsedAt: Date.now() });
    await db.doc(`passkey_confirm/${u.uid}`).set({ at: Date.now() }); info('passkey.confirmed', { uid: u.uid });
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
