import { z } from 'zod';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { MAX_PASSKEYS, RECENT_LOGIN_SEC, b64u, cleanName, origins, rpID, takeChallenge } from '@/lib/passkey';
import { notify } from '@/lib/audit';
import { info, warn } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
const Body = z.object({ challengeId: z.string().min(10).max(64), name: z.string().max(80).optional(), response: z.record(z.string(), z.unknown()) });
// Étape 2 : vérifie la réponse du téléphone (défi, domaine, vérification biométrique) puis enregistre la clé PUBLIQUE.
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkreg_' + u.uid, 15, 3600);
    if (Date.now() / 1000 - u.authTime > RECENT_LOGIN_SEC) throw new HttpError(403, 'recent_login_required');
    const b = Body.parse(await req.json()), challenge = await takeChallenge(b.challengeId, 'register', u.uid);
    const v = await verifyRegistrationResponse({ response: b.response as any, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rpID(), requireUserVerification: true }).catch(e => { warn('passkey.register_invalid', { uid: u.uid, message: (e as Error).message }); throw new HttpError(400, 'passkey_invalid'); });
    if (!v.verified || !v.registrationInfo) throw new HttpError(400, 'passkey_invalid');
    const c = v.registrationInfo.credential, ref = db.doc(`passkeys/${c.id}`), name = cleanName(b.name);
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) throw new HttpError(409, 'passkey_exists');
      if ((await tx.get(db.collection('passkeys').where('uid', '==', u.uid))).size >= MAX_PASSKEYS) throw new HttpError(400, 'passkey_limit');
      tx.set(ref, { uid: u.uid, name, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports ?? [], deviceType: v.registrationInfo!.credentialDeviceType, backedUp: v.registrationInfo!.credentialBackedUp, createdAt: Date.now() });
    });
    info('passkey.registered', { uid: u.uid });
    await notify(u.uid, 'Connexion par empreinte activée', `L’appareil « ${name} » peut maintenant ouvrir votre compte avec l’empreinte ou le visage. Si ce n’est pas vous, retirez-le dans Paramètres et changez votre mot de passe.`);
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
