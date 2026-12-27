import { db, messaging } from './firebase-admin';
import { warn } from './log';

// Notifications push par Firebase Cloud Messaging (Chrome, Edge, Firefox, Safari, application installée sur Android et iPhone).
// Un appareil = un identifiant d'installation Firebase (« fid »). Messages « data » seuls : c'est notre service worker qui les affiche.
export type PushApp = 'main' | 'caisse';
// `safe` : texte envoyé à la place (sans le code) sur un appareil dont le compte s'est déconnecté.
export type Push = { title: string; body?: string; url?: string; ttl?: number; tag?: string; safe?: { title: string; body?: string } };
export const isFid = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(v);
export function pushDestination(title: string, body = '', app: PushApp = 'main') {
  if (app === 'caisse') return '/app';
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const heading = normalize(title), text = `${heading} ${normalize(body)}`;
  if (heading.includes('numero') || heading.includes('sms')) return '/dashboard/mes-numeros';
  if (text.includes('esim')) return '/dashboard/esim';
  if (heading.includes('transfert')) return '/dashboard/transferts';
  if (text.includes('compte bancaire') || text.includes('banque')) return '/dashboard/comptes-bancaires';
  if (heading.includes('retrait de carte')) return '/dashboard/carte-pro';
  if (text.includes('retrait')) return '/dashboard/withdrawals';
  if (text.includes('compte active') || text.includes('api et la licence')) return '/dashboard/api';
  if (text.includes('depot bloque') || text.includes('compte bloque')) return '/dashboard/compte-bloque';
  if (text.includes('virtuals cards pro') || text.includes('carte pro')) return '/dashboard/carte-pro';
  if (heading.includes('carte virtuelle') || heading.includes('operation carte') || heading.includes('credit cartes')) return '/dashboard/cards';
  if (text.includes('solde') || text.includes('recharge')) return '/dashboard/balances';
  if (text.includes('carte') || text.includes('kyc')) return '/dashboard/mes-cartes';
  if (text.includes('identite')) return '/dashboard/carte-pro';
  if (text.includes('paiement')) return '/dashboard/transactions';
  return '/dashboard';
}
const ref = (fid: string) => db.doc(`push_devices/${fid}`);
export const saveDevice = (uid: string, app: PushApp, fid: string) => ref(fid).set({ uid, app, fid, at: Date.now() });   // un appareil n'appartient qu'au dernier compte qui l'a activé
/** Déconnexion : l'appareil continue de recevoir toutes les notifications. */
export async function signOutDevice(uid: string, fid: string) { if ((await ref(fid).get()).data()?.uid === uid) await ref(fid).set({ out: true }, { merge: true }); }
export async function dropDevice(uid: string, fid: string) { if ((await ref(fid).get()).data()?.uid === uid) await ref(fid).delete(); }
/** Toutes les sessions sont fermées (mot de passe changé, compte suspendu) : plus aucune notification sur les appareils connus. */
export async function dropAllDevices(uid: string) { const s = await db.collection('push_devices').where('uid', '==', uid).limit(100).get(); await Promise.all(s.docs.map(d => d.ref.delete())); }

/** Envoie aux appareils du compte pour cette application. Ne lève jamais d'erreur ; renvoie le nombre d'appareils atteints. */
export async function pushUser(uid: string, app: PushApp, p: Push): Promise<number> {
  try {
    const docs = (await db.collection('push_devices').where('uid', '==', uid).limit(50).get()).docs.filter(d => d.data().app === app);
    if (!docs.length) return 0;
    const data = (out: boolean): Record<string, string> => { const t = out && p.safe ? p.safe : p; return { title: t.title.slice(0, 150), body: (t.body ?? '').slice(0, 500), url: p.url ?? pushDestination(p.title, p.body, app), ...(p.tag ? { tag: p.tag } : {}) }; };
    const r = await messaging.sendEach(docs.map(d => ({ fid: d.data().fid as string, data: data(d.data().out === true), webpush: { headers: { TTL: String(p.ttl ?? 86400), Urgency: 'high' } } })));
    await Promise.all(r.responses.map((x, i) => {
      if (x.success) return null;
      const code = x.error?.code ?? '';
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') return docs[i].ref.delete().catch(() => {});
      warn('push.failed', { code }); return null;
    }));
    return r.successCount;
  } catch (e) { warn('push.error', { message: (e as Error).message }); return 0; }
}
