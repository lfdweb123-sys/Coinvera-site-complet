import { guard } from '@/lib/scarab/http';
import { rateLimit } from '@/lib/ratelimit';
import { KYC, sendKyc } from '@/lib/bank';
// Les photos transitent ici une seule fois : elles sont transmises au prestataire et jamais conservées.
export const POST = guard(async (req, _c, u) => { const b = KYC.parse(await req.json()); await rateLimit('bankkyc_' + u.uid, 5, 86400); return Response.json({ customer: await sendKyc(u.uid, b) }, { status: 202 }); }, { allowDisabled: true });
