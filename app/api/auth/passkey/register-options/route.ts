import { generateRegistrationOptions } from '@simplewebauthn/server';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { MAX_PASSKEYS, RECENT_LOGIN_SEC, RP_NAME, putChallenge, rpID } from '@/lib/passkey';
import { rateLimit } from '@/lib/ratelimit';
// Étape 1 de l'ajout d'un appareil : exige une session ouverte récemment (reconnexion sinon) et la double authentification déjà validée.
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkopt_' + u.uid, 15, 3600);
    if (Date.now() / 1000 - u.authTime > RECENT_LOGIN_SEC) throw new HttpError(403, 'recent_login_required');
    const mine = await db.collection('passkeys').where('uid', '==', u.uid).get(); if (mine.size >= MAX_PASSKEYS) throw new HttpError(400, 'passkey_limit');
    const options = await generateRegistrationOptions({ rpName: RP_NAME, rpID: rpID(), userName: u.email, userDisplayName: u.merchant.fullName ?? u.email, userID: new TextEncoder().encode(u.uid), attestationType: 'none', timeout: 120_000,
      excludeCredentials: mine.docs.map(d => ({ id: d.id, transports: d.data().transports })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' } });   // empreinte / visage / code de l'appareil obligatoires
    return Response.json({ options, challengeId: await putChallenge(options.challenge, 'register', u.uid) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
