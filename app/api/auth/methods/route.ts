import { z } from 'zod';
import { adminAuth, db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { LABEL, METHODS, disabledOf, keepsAccess } from '@/lib/login-methods';
import { RECENT_LOGIN_SEC, recentlyConfirmed } from '@/lib/passkey';
import { notify } from '@/lib/audit';
import { info } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
const passkeyCount = async (uid: string) => (await db.collection('passkeys').where('uid', '==', uid).get()).size;
export async function GET(req: Request) {
  try { const u = await requireUser(req); const fb = await adminAuth.getUser(u.uid), linked = fb.providerData.map(p => p.providerId), off = disabledOf(u.merchant);
    return Response.json({ current: u.provider ?? null, passkeys: await passkeyCount(u.uid), methods: METHODS.map(id => ({ id, label: LABEL[id], linked: linked.includes(id), enabled: !off.includes(id) })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
// Désactiver / réactiver une méthode sans la supprimer. Garde-fous : jamais la méthode de la session en cours, jamais la dernière façon d'entrer, et connexion récente (ou empreinte confirmée) pour désactiver.
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('lm_' + u.uid, 30, 3600);
    const b = z.object({ method: z.enum(METHODS), enabled: z.boolean() }).parse(await req.json());
    const off = new Set(disabledOf(u.merchant));
    if (!b.enabled) {
      if (u.provider === b.method) throw new HttpError(400, 'method_in_use');
      if (Date.now() / 1000 - u.authTime > RECENT_LOGIN_SEC && !(await recentlyConfirmed(u.uid))) throw new HttpError(403, 'recent_login_required');
      off.add(b.method);
      const linked = (await adminAuth.getUser(u.uid)).providerData.map(p => p.providerId);
      if (!keepsAccess(linked, [...off] as any, await passkeyCount(u.uid))) throw new HttpError(400, 'last_method');
    } else off.delete(b.method);
    await db.doc(`merchants/${u.uid}`).update({ disabledMethods: [...off] }); info('auth.method_toggled', { uid: u.uid, method: b.method, enabled: b.enabled });
    await notify(u.uid, b.enabled ? `Connexion ${LABEL[b.method]} réactivée` : `Connexion ${LABEL[b.method]} désactivée`, b.enabled ? 'Cette méthode peut de nouveau ouvrir votre compte.' : 'Cette méthode ne peut plus ouvrir votre compte (la liaison est conservée, vous pouvez la réactiver dans Paramètres). Si ce n’est pas vous, changez votre mot de passe.');
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
