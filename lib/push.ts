import { db, messaging } from './firebase-admin';
import { warn } from './log';

// Notifications push par Firebase Cloud Messaging (Chrome, Edge, Firefox, Safari, application installée sur Android et iPhone).
// Un appareil = un identifiant d'installation Firebase (« fid »). Messages « data » seuls : c'est notre service worker qui les affiche.
export type PushApp = 'main' | 'caisse';
export type Push = { title: string; body?: string; url?: string; ttl?: number; tag?: string };
export const isFid = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(v);
const ref = (fid: string) => db.doc(`push_devices/${fid}`);
export const saveDevice = (uid: string, app: PushApp, fid: string) => ref(fid).set({ uid, app, fid, at: Date.now() });   // un appareil n'appartient qu'au dernier compte qui l'a activé
export async function dropDevice(uid: string, fid: string) { if ((await ref(fid).get()).data()?.uid === uid) await ref(fid).delete(); }
/** Toutes les sessions sont fermées (mot de passe changé, compte suspendu) : plus aucune notification sur les appareils connus. */
export async function dropAllDevices(uid: string) { const s = await db.collection('push_devices').where('uid', '==', uid).limit(100).get(); await Promise.all(s.docs.map(d => d.ref.delete())); }

/** Envoie aux appareils du compte pour cette application. Ne lève jamais d'erreur ; renvoie le nombre d'appareils atteints. */
export async function pushUser(uid: string, app: PushApp, p: Push): Promise<number> {
  try {
    const docs = (await db.collection('push_devices').where('uid', '==', uid).limit(50).get()).docs.filter(d => d.data().app === app);
    if (!docs.length) return 0;
    const data: Record<string, string> = { title: p.title.slice(0, 150), body: (p.body ?? '').slice(0, 500), url: p.url ?? (app === 'caisse' ? '/app' : '/dashboard'), ...(p.tag ? { tag: p.tag } : {}) };
    const r = await messaging.sendEach(docs.map(d => ({ fid: d.data().fid as string, data, webpush: { headers: { TTL: String(p.ttl ?? 86400), Urgency: 'high' } } })));
    await Promise.all(r.responses.map((x, i) => {
      if (x.success) return null;
      const code = x.error?.code ?? '';
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') return docs[i].ref.delete().catch(() => {});
      warn('push.failed', { code }); return null;
    }));
    return r.successCount;
  } catch (e) { warn('push.error', { message: (e as Error).message }); return 0; }
}
