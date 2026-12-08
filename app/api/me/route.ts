import { fail, requireUserBasic } from '@/lib/auth';
import { trackConnection } from '@/lib/connections';
import { disabledMenus } from '@/lib/menus';
export async function GET(req: Request) {
  try { const u = await requireUserBasic(req); await trackConnection(req, u); return Response.json({ emailVerified: u.emailVerified, twoFactor: !!u.merchant.twoFactor, passkeyConfirm: !!u.merchant.passkeyConfirm, mfa: u.mfaOk, admin: u.role === 'admin', superAdmin: !!u.merchant.super, disabledMenus: u.role === 'admin' ? [] : await disabledMenus() }); } catch (e) { return fail(e); }
}
