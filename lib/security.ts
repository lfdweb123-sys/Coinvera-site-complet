import { pushUser } from './push';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Timestamp } from 'firebase-admin/firestore';
import { db } from './firebase-admin';
import { warn } from './log';
// Défense automatique : un comportement d'attaque (ou d'abus de fonds) verrouille le COMPTE (utilisateur connecté) ou bloque l'ADRESSE IP (visiteur anonyme), puis prévient l'administrateur.
// Jamais de verrouillage d'un compte à cause des échecs d'un tiers (un attaquant qui essaie le mot de passe d'une victime ne peut pas la bloquer) : les attaques anonymes bloquent l'IP.
// Les administrateurs ne sont jamais verrouillés. Un verrouillage dure jusqu'au déblocage par un administrateur.
export const who = new AsyncLocalStorage<{ uid?: string }>();   // utilisateur authentifié de la requête en cours (posé par verify())
export const bindUser = (uid: string) => who.enterWith({ uid });
export type Kind = 'no_funds' | 'admin_probe' | 'fuzzing' | 'brute_force' | 'scan' | 'other';
export const KIND_LABEL: Record<Kind, string> = { no_funds: 'Actions nécessitant des fonds sans aucun solde', admin_probe: 'Tentative d’accès à l’administration', fuzzing: 'Requêtes invalides en rafale (tentative d’injection ou de contournement)', brute_force: 'Trop de requêtes refusées (force brute)', scan: 'Recherche de failles (chemins sensibles)', other: 'Comportement suspect' };
export const IP_BLOCK_HOURS = 24;
export const NO_FUNDS_LIMIT = 3, NO_FUNDS_WINDOW_MIN = 30, FUZZ_LIMIT = 40, FUZZ_WINDOW_MIN = 10, VIOLATION_LIMIT = 15, VIOLATION_WINDOW_MIN = 10, PROBE_LIMIT = 3, PROBE_WINDOW_MIN = 10;
export const ipKey = (ip: string) => ip.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 60);
// Compteur par fenêtre fixe : renvoie le nombre d'occurrences dans la fenêtre courante.
export async function bump(key: string, windowMin: number): Promise<number> {
  const win = Math.floor(Date.now() / (windowMin * 60000)), ref = db.doc(`idempotency_records/sec_${key.replace(/[^a-zA-Z0-9]/g, '_')}_${win}`), exp = Date.now() + windowMin * 120000;
  return db.runTransaction(async tx => { const n = ((await tx.get(ref)).data()?.n ?? 0) + 1; tx.set(ref, { n, expiresAt: exp, ttl: Timestamp.fromMillis(exp) }); return n; });
}
async function alert(a: { type: 'account' | 'ip'; target: string; kind: Kind; detail: string; email?: string }) {
  const ref = await db.collection('security_alerts').add({ ...a, kindLabel: KIND_LABEL[a.kind], status: 'open', createdAt: new Date() });
  try {   // tableau de bord : une notification dans la cloche de chaque administrateur (sans e-mail multiple : un seul e-mail d'alerte part ci-dessous)
    const admins = await db.collection('admins').get(); const title = a.type === 'account' ? 'Compte verrouillé automatiquement' : 'Adresse IP bloquée automatiquement';
    await Promise.all(admins.docs.map(d => db.collection('notifications').add({ merchantId: d.id, title, body: `${KIND_LABEL[a.kind]} — ${a.email ?? a.target}. À examiner dans Sécurité › Alertes.`, read: false, createdAt: new Date() })));
    await Promise.all(admins.docs.map(d => pushUser(d.id, 'main', { title, body: `${KIND_LABEL[a.kind]} — ${a.email ?? a.target}.`, url: '/admin/alertes-securite' })));
  } catch (e) { warn('security.dashboard_failed', { message: (e as Error).message }); }
  try {
    const { alertAdmins } = await import('./admin-alert');
    await alertAdmins(a.type === 'account' ? 'Alerte sécurité : compte verrouillé' : 'Alerte sécurité : adresse IP bloquée', [`Le système a réagi automatiquement : ${KIND_LABEL[a.kind]}.`, 'Examinez la situation puis débloquez si nécessaire depuis l’administration (Sécurité › Alertes).'], [[a.type === 'account' ? 'Compte' : 'Adresse IP', a.email ?? a.target], ['Détail', a.detail.slice(0, 300)], ['Heure', new Date().toISOString()]]);
  } catch (e) { warn('security.mail_failed', { message: (e as Error).message }); }
  return ref.id;
}
/** Verrouille un compte utilisateur (jamais un administrateur). Sans effet s'il est déjà verrouillé. */
export async function lockAccount(uid: string, kind: Kind, detail: string): Promise<boolean> {
  try {
    if ((await db.doc(`admins/${uid}`).get()).exists) return false;
    const ref = db.doc(`merchants/${uid}`), s = await ref.get(); if (!s.exists || s.data()?.securityLock) return false;
    await ref.update({ securityLock: { at: Date.now(), kind, detail: detail.slice(0, 300) } });
    warn('security.account_locked', { uid, kind }); await alert({ type: 'account', target: uid, kind, detail, email: s.data()?.email }); return true;
  } catch (e) { warn('security.lock_failed', { uid, message: (e as Error).message }); return false; }
}
export async function unlockAccount(uid: string) { await db.doc(`merchants/${uid}`).update({ securityLock: null }); await resolve('account', uid); }
export async function blockIp(ip: string, kind: Kind, detail: string, hours = IP_BLOCK_HOURS): Promise<boolean> {
  try {
    if (!ip || ip === 'x') return false; const ref = db.doc(`blocked_ips/${ipKey(ip)}`), s = await ref.get(); if (s.exists && (s.data()?.until ?? 0) > Date.now()) return false;
    await ref.set({ ip, kind, detail: detail.slice(0, 300), at: Date.now(), until: Date.now() + hours * 3600000 });
    warn('security.ip_blocked', { ip, kind }); await alert({ type: 'ip', target: ip, kind, detail }); return true;
  } catch (e) { warn('security.block_failed', { message: (e as Error).message }); return false; }
}
export async function unblockIp(ip: string) { await db.doc(`blocked_ips/${ipKey(ip)}`).delete(); await resolve('ip', ip); }
async function resolve(type: string, target: string) {
  const q = await db.collection('security_alerts').where('type', '==', type).where('target', '==', target).get();
  await Promise.all(q.docs.filter(d => d.data().status === 'open').map(d => d.ref.update({ status: 'resolved', resolvedAt: new Date() })));
}
const cache = new Map<string, { v: boolean; t: number }>();
/** Adresse IP bloquée ? Résultat gardé 30 s en mémoire ; en cas de panne on laisse passer (un incident ne doit jamais couper le site). */
export async function ipIsBlocked(ip: string): Promise<boolean> {
  if (!ip || ip === 'x') return false; const c = cache.get(ip); if (c && Date.now() - c.t < 30000) return c.v;
  let v = false; try { const d = (await db.doc(`blocked_ips/${ipKey(ip)}`).get()).data(); v = !!d && d.until > Date.now(); } catch { return false; }
  if (cache.size > 2000) cache.clear(); cache.set(ip, { v, t: Date.now() }); return v;
}
/** Total des fonds de l'utilisateur, tous compartiments. */
export async function totalFunds(uid: string): Promise<number> {
  const b = (await db.doc(`balances/${uid}`).get()).data() ?? {};
  return ['available', 'card_credit', 'scarab_credit', 'vault_locked', 'reserved'].reduce((s, k) => s + (Number(b[k]) || 0), 0);
}
/** Appelé quand une requête d'un utilisateur connecté a été refusée : détecte l'abus de fonds et les rafales d'entrées invalides. */
export async function onRejected(code: string, status: number, uid?: string) {
  try {
    if (!uid) return;
    if (/^insufficient_(balance|funds)$/.test(code)) {
      if (await bump('nofunds_' + uid, NO_FUNDS_WINDOW_MIN) >= NO_FUNDS_LIMIT && await totalFunds(uid) === 0) await lockAccount(uid, 'no_funds', `Aucun fonds, ${NO_FUNDS_LIMIT} actions nécessitant des fonds en ${NO_FUNDS_WINDOW_MIN} min (dernière : ${code}).`);
    } else if (status === 400 || status === 422) {
      if (await bump('fuzz_' + uid, FUZZ_WINDOW_MIN) >= FUZZ_LIMIT) await lockAccount(uid, 'fuzzing', `${FUZZ_LIMIT} requêtes invalides en ${FUZZ_WINDOW_MIN} min.`);
    }
  } catch (e) { warn('security.signal_failed', { message: (e as Error).message }); }
}
/** Un limiteur de débit vient de refuser une requête : trop de refus d'une même adresse = force brute → blocage de l'adresse. */
export async function onRateLimited(key: string) {
  try {
    const m = /^[a-z0-9]+_([0-9a-fA-F.:]{3,45})$/.exec(key); if (!m) return;
    if (await bump('viol_' + m[1], VIOLATION_WINDOW_MIN) >= VIOLATION_LIMIT) await blockIp(m[1], 'brute_force', `${VIOLATION_LIMIT} requêtes refusées (limite de débit) en ${VIOLATION_WINDOW_MIN} min.`);
  } catch (e) { warn('security.signal_failed', { message: (e as Error).message }); }
}
/** Un utilisateur non administrateur appelle l'administration : verrouillage immédiat. */
export const onAdminProbe = (uid: string, path = '') => lockAccount(uid, 'admin_probe', 'Appel d’une fonction d’administration sans en avoir le droit. ' + path);
/** Chemin sensible demandé par un visiteur (.env, .git, wp-admin, ../…) : blocage de l'adresse après quelques essais. */
export const PROBE_RE = /(^|\/)(\.env[^/]*|\.git|\.svn|\.aws|\.ssh|\.htaccess|\.DS_Store|wp-admin|wp-login\.php|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma|cgi-bin|vendor\/phpunit|etc\/passwd|boot\.ini|actuator|server-status|config\.php|backup\.(zip|sql|tar)|id_rsa)(?=[/.?]|$)|\.\.(\/|%2f|\\|%5c)|%00|<script/i;
/** Signatures d'attaque dans une adresse (chemin ou paramètres) : script injecté, injection SQL ou NoSQL, traversée de dossiers, Log4Shell. Volontairement précises pour ne jamais bloquer une recherche normale. */
const INJECT_RE = /<\s*\/?\s*(script|iframe|object|embed|svg)\b|javascript\s*:|\bon(error|load|click|mouseover|focus)\s*=|\bunion\b[\s+*\/()]+(all[\s+*\/()]+)?select\b|['"`]\s*\)?\s*\b(or|and)\b\s+['"`]?\w+['"`]?\s*=\s*['"`]?\w+|;\s*(drop|delete|truncate|alter)\s+(table|from)\b|\b(sleep|benchmark|pg_sleep)\s*\(\s*\d|information_schema|\[\$(ne|gt|gte|lt|where|regex|in|nin|or|and)\]|\$where\b|\$\{jndi:|\.\.[\/\\]|\u0000/i;
/** Adresse malveillante ? Décodée jusqu'à deux fois (double encodage). Dans le CHEMIN, une barre oblique encodée (%2F, %5C) est toujours refusée : elle servirait à viser un autre document. */
export function isAttack(path: string, search = ''): boolean {
  if (PROBE_RE.test(path) || PROBE_RE.test(search) || /%2f|%5c/i.test(path)) return true;
  for (const part of [path, search.replace(/\+/g, ' ')]) {
    let v = part;
    for (let i = 0; i < 2; i++) { try { v = decodeURIComponent(v); } catch { if (i === 0 && part === path) return true; break; } if (INJECT_RE.test(v)) return true; }
    if (INJECT_RE.test(part)) return true;
  }
  return false;
}
export async function onProbe(ip: string, path: string) {
  try { if (await bump('probe_' + ip, PROBE_WINDOW_MIN) >= PROBE_LIMIT) await blockIp(ip, 'scan', 'Chemins sensibles demandés : ' + path.slice(0, 120)); } catch { /* ignoré */ }
}
