import { z } from 'zod';
import { fail, requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { rateLimit } from '@/lib/ratelimit';
import { createUserByAdmin } from '@/lib/admin-users';
const S = z.object({ email: z.string().email().max(160), fullName: z.string().trim().min(2).max(80), company: z.string().trim().max(80).default(''), phone: z.string().max(30).default('').transform(v => v.replace(/\D/g, '').replace(/^00/, '')).refine(v => v === '' || (v.length >= 8 && v.length <= 15)) });
export async function POST(req: Request) {
  try {
    const a = await requireAdmin(req); await rateLimit('adminuser_' + a.uid, 30, 3600);
    const p = S.safeParse(await req.json()); if (!p.success) return Response.json({ error: 'invalid_request' }, { status: 400 });
    const r = await createUserByAdmin(p.data);
    await audit(a.uid, 'merchant.created', { merchantId: r.uid, email: r.email, mailed: r.mailed, whatsapp: r.whatsapp?.sent ?? null });
    return Response.json(r, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
