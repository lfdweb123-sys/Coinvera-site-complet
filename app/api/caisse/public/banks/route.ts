import { fail } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { banks } from '@/lib/fiat/feexpay';
// Banques proposées par Pay with Bank (Nigéria) : liste publique, limitée en débit.
export async function GET(req: Request) { try { await rateLimit('csbanks_' + ipOf(req), 30, 600); return Response.json({ banks: await banks() }, { headers: { 'Cache-Control': 'private, max-age=300' } }); } catch (e) { return fail(e); } }
