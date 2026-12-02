import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { RECENT_LOGIN_SEC, recentlyConfirmed } from '@/lib/passkey';
import { notify } from '@/lib/audit';
import { info } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
// Option « confirmer les actions sensibles par empreinte ». Activer : au moins un appareil enregistré. Désactiver : connexion récente OU confirmation par empreinte (pas de simple clic depuis une session volée).
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkset_' + u.uid, 20, 3600);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(await req.json());
    if (enabled) { if ((await db.collection('passkeys').where('uid', '==', u.uid).limit(1).get()).empty) throw new HttpError(400, 'passkey_none'); }
    else if (u.merchant.passkeyConfirm && Date.now() / 1000 - u.authTime > RECENT_LOGIN_SEC && !(await recentlyConfirmed(u.uid))) throw new HttpError(403, 'recent_login_required');
    await db.doc(`merchants/${u.uid}`).update({ passkeyConfirm: enabled }); info('passkey.confirm_setting', { uid: u.uid, enabled });
    await notify(u.uid, enabled ? 'Confirmation par empreinte activée' : 'Confirmation par empreinte désactivée', enabled ? 'L’empreinte sera demandée avant d’afficher les détails d’une carte, de retirer des fonds ou de changer l’adresse de retrait.' : 'L’empreinte n’est plus demandée avant les actions sensibles. Si ce n’est pas vous, changez votre mot de passe.');
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
