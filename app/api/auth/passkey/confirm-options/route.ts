import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { putChallenge, rpID } from '@/lib/passkey';
import { rateLimit } from '@/lib/ratelimit';
// Confirmation (action sensible ou déverrouillage de l'application) : seuls les appareils DE CE COMPTE sont proposés.
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkco_' + u.uid, 40, 3600);
    const mine = await db.collection('passkeys').where('uid', '==', u.uid).get(); if (mine.empty) throw new HttpError(400, 'passkey_none');
    const options = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required', timeout: 120_000, allowCredentials: mine.docs.map(d => ({ id: d.id, transports: d.data().transports })) });
    return Response.json({ options, challengeId: await putChallenge(options.challenge, 'confirm', u.uid) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
