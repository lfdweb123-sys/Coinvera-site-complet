import { disabledOf } from '@/lib/login-methods';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireUser } from '@/lib/auth';
import { notify } from '@/lib/audit';
import { info } from '@/lib/log';
import { rateLimit } from '@/lib/ratelimit';
// Liste des appareils enregistrés (sans aucune clé) et suppression d'un appareil.
export async function GET(req: Request) {
  try { const u = await requireUser(req);
    const s = await db.collection('passkeys').where('uid', '==', u.uid).get();
    return Response.json({ items: s.docs.map(d => ({ id: d.id, name: d.data().name, createdAt: d.data().createdAt, lastUsedAt: d.data().lastUsedAt ?? null })).sort((a, b) => a.createdAt - b.createdAt) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
export async function DELETE(req: Request) {
  try { const u = await requireUser(req); await rateLimit('pkdel_' + u.uid, 20, 3600);
    const { id } = z.object({ id: z.string().min(1).max(1500) }).parse(await req.json());
    const ref = db.doc(`passkeys/${id}`), d = (await ref.get()).data(); if (!d || d.uid !== u.uid) throw new HttpError(404, 'not_found');
    await ref.delete(); info('passkey.removed', { uid: u.uid });
    if ((await db.collection('passkeys').where('uid', '==', u.uid).limit(1).get()).empty && (u.merchant.passkeyConfirm || disabledOf(u.merchant).length)) await db.doc(`merchants/${u.uid}`).update({ passkeyConfirm: false, disabledMethods: [] });   // plus d'appareil : toutes les méthodes sont rouvertes (jamais de compte sans entrée)   // plus d'appareil : l'option ne peut plus rien exiger
    await notify(u.uid, 'Appareil retiré de la connexion par empreinte', `« ${d.name} » ne peut plus ouvrir votre compte par empreinte ou visage. Si ce n’est pas vous, changez votre mot de passe.`);
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
