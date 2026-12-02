import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { fail } from '@/lib/auth';
import { putChallenge, rpID } from '@/lib/passkey';
import { ipOf, rateLimit } from '@/lib/ratelimit';
// Connexion sans saisir d'adresse : le téléphone propose lui-même la clé enregistrée pour ce site.
export async function POST(req: Request) {
  try { await rateLimit('pklo_' + ipOf(req), 30, 600);
    const options = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required', timeout: 120_000 });
    return Response.json({ options, challengeId: await putChallenge(options.challenge, 'login') }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
