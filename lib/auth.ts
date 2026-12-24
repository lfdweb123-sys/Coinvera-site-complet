import { isBlocked } from '@/lib/login-methods';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, db } from './firebase-admin';
import { info, warn, error } from './log';
import { checkEnv } from './env';
import { sessionRevoked } from './sessions';
import { actAllowed, actTarget } from './act-for';
import { bindUser, who, onRejected, onAdminProbe } from './security';
export class HttpError extends Error { constructor(public status: number, public code: string, public extra?: Record<string, unknown>) { super(code); } }
// Un administrateur n'est PAS un marchand : son profil est dans `admins/{uid}`. Un ancien profil marchand d'admin est migre puis supprime.
async function loadAdmin(dec: any): Promise<Record<string, any> | null> {
  const ref = db.doc(`admins/${dec.uid}`); const s = await ref.get(); if (s.exists) return s.data()!;
  const setup = (await db.doc('system/setup').get()).data(); const legacy = await db.doc(`merchants/${dec.uid}`).get();
  if (!legacy.exists && setup?.uid !== dec.uid) return null;
  const l = legacy.data() ?? {}; const data = { email: dec.email, fullName: l.fullName ?? 'Administrateur', status: 'active', super: setup?.uid === dec.uid, twoFactor: false, createdAt: FieldValue.serverTimestamp() };
  await ref.set(data);
  if (legacy.exists) { const b = db.batch(); for (const c of ['merchants', 'merchant_settings', 'balances', 'api_activations']) b.delete(db.doc(`${c}/${dec.uid}`)); await b.commit(); }
  info('admin.profile_created', { uid: dec.uid, super: data.super, migrated: legacy.exists }); return data;
}
export const DEFINITIVE_TOKEN_ERRORS = new Set(['auth/id-token-expired', 'auth/id-token-revoked', 'auth/argument-error', 'auth/invalid-id-token', 'auth/invalid-user-token', 'auth/user-disabled', 'auth/user-not-found', 'auth/user-token-expired']);
async function verify(req: Request, o: { mfa: boolean; verified: boolean; lockOk?: boolean }) {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!t) throw new HttpError(401, 'unauthenticated');
  // 401 seulement si le jeton est réellement invalide, expiré ou révoqué. Une panne passagère de la vérification (réseau, service d'authentification) répond 503 : le navigateur garde alors la session au lieu de déconnecter l'utilisateur.
  const dec = await adminAuth.verifyIdToken(t, true).catch((e: any) => { warn('auth.invalid_token', { reason: e?.code }); throw new HttpError(DEFINITIVE_TOKEN_ERRORS.has(e?.code) ? 401 : 503, DEFINITIVE_TOKEN_ERRORS.has(e?.code) ? 'invalid_token' : 'auth_unavailable'); });
  if (await sessionRevoked(dec.uid, dec.auth_time)) throw new HttpError(401, 'invalid_token');   // session fermée par « Se déconnecter »
  if (o.verified && !dec.email_verified) { warn('auth.email_not_verified', { uid: dec.uid }); throw new HttpError(403, 'email_not_verified'); }
  const role = (dec.role as string) ?? 'merchant';
  const prof: Record<string, any> | null = role === 'admin' ? await loadAdmin(dec) : (await db.doc(`merchants/${dec.uid}`).get()).data() ?? null;
  if (!prof || prof.status !== 'active') { warn('auth.account_unavailable', { uid: dec.uid, role }); throw new HttpError(403, 'account_disabled'); }
  if (isBlocked(prof, (dec.firebase as any)?.sign_in_provider)) { warn('auth.method_disabled', { uid: dec.uid, provider: (dec.firebase as any)?.sign_in_provider }); throw new HttpError(401, 'login_method_disabled'); }   // méthode désactivée par le titulaire du compte
  if (prof.securityLock && role !== 'admin' && !o.lockOk) { warn('auth.account_locked', { uid: dec.uid }); throw new HttpError(403, 'account_locked'); }   // compte verrouillé automatiquement : plus rien ne passe tant qu'un administrateur ne l'a pas débloqué
  bindUser(dec.uid);
  let mfaOk = true;
  if (prof.twoFactor) mfaOk = (await db.doc(`mfa_sessions/${dec.uid}`).get()).data()?.authTime === dec.auth_time;
  if (o.mfa && !mfaOk) { warn('auth.mfa_required', { uid: dec.uid }); throw new HttpError(403, 'mfa_required'); }
  return { uid: dec.uid, role, provider: (dec.firebase as any)?.sign_in_provider as string | undefined, merchant: prof, authTime: dec.auth_time as number, emailVerified: !!dec.email_verified, mfaOk, email: dec.email as string };
}
export async function requireUser(req: Request) {
  const u = await verify(req, { mfa: true, verified: true });
  const target = req.headers.get('x-act-for'); if (!target) return u;
  // Achat fait par un administrateur pour un client (lib/act-for.ts) : routes listées seulement, sinon refus (jamais un repli silencieux sur le compte administrateur).
  const path = new URL(req.url).pathname;
  if (u.role !== 'admin' || !u.merchant.twoFactor || !actAllowed(req.method, path)) { warn('auth.act_for_refused', { uid: u.uid, path }); throw new HttpError(403, 'forbidden'); }
  const client = await actTarget(target); if (!client) throw new HttpError(403, 'account_disabled');
  if (req.method !== 'GET') { const { audit } = await import('./audit'); await audit(u.uid, 'merchant.act_for', { merchantId: target, method: req.method, path }); }
  return { ...u, uid: target, role: 'merchant', merchant: client, email: String(client.email ?? ''), provider: undefined };
}
/** Pour /api/me uniquement : laisse passer un compte verrouillé afin d'afficher la page de verrouillage. */
export const requireUserLockable = (req: Request) => verify(req, { mfa: false, verified: false, lockOk: true });
export const requireUserBasic = (req: Request) => verify(req, { mfa: false, verified: false });
export async function requireAdmin(req: Request) {
  const u = await verify(req, { mfa: true, verified: true });   // jamais « au nom de » quelqu’un
  if (u.role !== 'admin') { warn('auth.forbidden_admin', { uid: u.uid }); await onAdminProbe(u.uid, new URL(req.url).pathname); throw new HttpError(403, 'forbidden'); }
  if (!u.merchant.twoFactor) { warn('auth.admin_mfa_setup_required', { uid: u.uid }); throw new HttpError(403, 'mfa_setup_required'); }   // un administrateur doit protéger son accès par la double authentification
  return u;
}
// Seul l'administrateur principal (cree en premier) gere les autres administrateurs et ne peut lui-meme etre ni modifie ni supprime.
export async function requireSuper(req: Request) {
  const u = await requireAdmin(req);
  if (!u.merchant.super) { warn('auth.forbidden_super', { uid: u.uid }); throw new HttpError(403, 'forbidden'); }
  return u;
}
// Signale une erreur serveur à l'administrateur et au support (sans bloquer la réponse ; import dynamique pour éviter les cycles).
function notifyCritical(title: string, message?: string) {
  const p = import('./critical').then(m => m.reportCritical({ kind: 'server', title, message })).catch(() => {});
  try { import('next/server').then(m => (m as any).after?.(p)).catch(() => {}); } catch { /* hors requête */ }
}
function afterTask(p: Promise<unknown>) { p.catch(() => {}); try { import('next/server').then(m => (m as any).after?.(p)).catch(() => {}); } catch { /* hors requête */ } }
export const fail = (e: unknown) => {
  if (e instanceof HttpError) { if (e.status >= 500) { error('http.error', { status: e.status, code: e.code }); notifyCritical('Erreur serveur ' + e.status, e.code); } else { info('http.rejected', { status: e.status, code: e.code }); const uid = who.getStore()?.uid; if (uid && e.status < 500) afterTask(onRejected(e.code, e.status, uid)); } return Response.json({ error: e.code, ...(e.extra ?? {}) }, { status: e.status }); }
  checkEnv(); const err = e as Error; error('unhandled', { message: err?.message, stack: String(err?.stack ?? '').split('\n').slice(0, 4).join(' | ') });
  if (err?.name === 'ZodError') { const uid = who.getStore()?.uid; if (uid) afterTask(onRejected('invalid_input', 400, uid)); }
  if (err?.name !== 'ZodError' && !(err instanceof SyntaxError)) notifyCritical('Erreur serveur inattendue', err?.message);   // entrée invalide = erreur de l'appelant, pas un incident
  return Response.json({ error: 'internal_error' }, { status: 500 });
};
