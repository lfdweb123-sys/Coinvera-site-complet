'use client';
import { getMessaging, isSupported, onRegistered, register, unregister } from 'firebase/messaging';
import { api, auth } from './client';

export type PushApp = 'main' | 'caisse';
export type PushOpts = { app: PushApp; base?: string };
const route = (app: PushApp) => (app === 'caisse' ? '/api/caisse/push' : '/api/push');
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sans stockage */ } };
const sw = (o: PushOpts) => ({ url: o.app === 'caisse' ? `${o.base ?? ''}/sw` : '/sw.js', scope: o.app === 'caisse' && o.base ? `${o.base}/` : '/' });

export const pushSupported = async () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window && await isSupported().catch(() => false);
/** Activées sur cet appareil. */
export const pushOn = () => typeof Notification !== 'undefined' && Notification.permission === 'granted' && !!get('cv_fid') && !get('cv_push_off');

async function connect(o: PushOpts, fresh: boolean) {
  const s = sw(o);
  const reg = (await navigator.serviceWorker.getRegistration(s.scope)) ?? await navigator.serviceWorker.register(s.url, { scope: s.scope });
  if (!reg.active) await navigator.serviceWorker.ready;
  if (fresh && !get('cv_fid')) await (await reg.pushManager.getSubscription())?.unsubscribe();   // ancien abonnement (autre clé) : il est remplacé
  const m = getMessaging(auth.app);
  await new Promise<void>((resolve, reject) => {
    const off = onRegistered(m, fid => { off(); api(route(o.app), { method: 'POST', body: JSON.stringify({ fid }) }).then(() => { set('cv_fid', fid); resolve(); }, reject); });
    register(m, { serviceWorkerRegistration: reg, ...(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ? { vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY } : {}) }).catch(x => { off(); reject(x); });
  });
}
/** À appeler depuis un clic : demande l'autorisation puis enregistre l'appareil. false si l'utilisateur refuse. */
export async function enablePush(o: PushOpts) {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  set('cv_push_off', null); await connect(o, true); return true;
}
/** À l'ouverture : rattache au compte connecté un appareil déjà autorisé. Ne demande rien et ne remplace pas un ancien abonnement. */
export async function syncPush(o: PushOpts) {
  if (!(await pushSupported()) || Notification.permission !== 'granted' || get('cv_push_off')) return;
  const s = sw(o), old = await (await navigator.serviceWorker.getRegistration(s.scope))?.pushManager.getSubscription();
  if (!get('cv_fid') && old) return;
  await connect(o, false);
}
/** Déconnexion : l'appareil reste abonné et reçoit toujours les notifications (sans les codes de vérification). */
export async function leavePush(app: PushApp) {
  const fid = get('cv_fid'); if (!fid) return;
  try { await api(route(app), { method: 'PATCH', body: JSON.stringify({ fid }) }); } catch { /* hors ligne ou session déjà fermée */ }
}
/** Retire cet appareil du compte (bouton « Désactiver »). */
export async function forgetPush(app: PushApp) {
  const fid = get('cv_fid'); if (!fid) return;
  try { await api(route(app), { method: 'DELETE', body: JSON.stringify({ fid }) }); } catch { /* hors ligne ou session déjà fermée */ }
}
export async function disablePush(o: PushOpts) {
  await forgetPush(o.app); set('cv_push_off', '1');
  try { if (get('cv_fid')) await unregister(getMessaging(auth.app)); } catch { /* déjà retiré */ }
  set('cv_fid', null);
  const reg = await navigator.serviceWorker.getRegistration(sw(o).scope);
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}
