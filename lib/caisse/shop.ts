import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, db } from '../firebase-admin';
import { fail, HttpError, DEFINITIVE_TOKEN_ERRORS } from '../auth';
import { bindUser } from '../security';
import { sessionRevoked } from '../sessions';
import { warn } from '../log';
import { hasFeature, isTesterEmail, type Feature, type Costs, CAISSE_FEE_BPS, COST_KEYS, DEFAULT_COSTS, MIN_COMMISSION_BPS, costMax, DEFAULT_COMMISSION_BPS, DEFAULT_WITHDRAW_FEE_BPS, COUNTRIES, countryOf, planOf, slugify, type PlanId } from './config';
import { fiatSettings } from '../fiat/settings';
import { mfaPassed, mfaState, type MfaState } from './mfa';
export type Shop = { uid: string; name: string; slug: string; cc: string; cur: 'XOF' | 'NGN'; phone: string; email: string; status: 'active' | 'suspended'; plan: PlanId | null; subUntil: number; balance: number; orderSeq: number; catalogOpen: boolean; tester?: boolean; waAuto?: boolean; brandColor?: string | null; welcome?: string | null; payout?: Record<string, any> | null; payoutChangedAt?: number; createdAt: number; emailVerified?: boolean };
export const shopRef = (uid: string) => db.doc(`caisse_shops/${uid}`);
export const subActive = (s: { subUntil?: number }) => (s.subUntil ?? 0) > Date.now();
/** Réglages de la caisse : commission payée par le client (admin : caisse_settings/config) et frais retenus par l'opérateur (réglage FeexPay existant). */
export async function caisseSettings() {
  let cfg: Record<string, any> = {}; try { cfg = (await db.doc('caisse_settings/config').get()).data() ?? {}; } catch { /* valeurs par défaut */ }
  const num = (v: unknown, def: number, max: number) => (v !== undefined && v !== null && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Math.round(Number(v)) : def);
  const costs = Object.fromEntries(COST_KEYS.map(k => [k, num(cfg.costs?.[k], DEFAULT_COSTS[k], costMax(k))])) as Costs;
  let feeBps = CAISSE_FEE_BPS; try { const f = (await fiatSettings()).feeBps; if (Number.isFinite(f)) feeBps = f; } catch { /* valeur par défaut */ }
  return { commissionBps: Math.max(MIN_COMMISSION_BPS, num(cfg.commissionBps, DEFAULT_COMMISSION_BPS, 2000)), feeBps, withdrawFeeBps: Math.max(costs.payoutBps, num(cfg.withdrawFeeBps, DEFAULT_WITHDRAW_FEE_BPS, 2000)), costs };   // le frais de retrait couvre toujours le coût du versement
}
export type Authed = { uid: string; email: string; emailVerified: boolean; shop: Shop | null; admin: boolean; authTime: number; mfa: MfaState; mfaOk: boolean };
/** Utilisateur authentifié (jeton vérifié, révocation comprise). Ne demande PAS de profil marchand Coinvera : la caisse a ses propres boutiques. */
export async function requireCaisseUser(req: Request, opt: { mfa?: boolean } = {}): Promise<Authed> {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, ''); if (!t) throw new HttpError(401, 'unauthenticated');
  const dec = await adminAuth.verifyIdToken(t, true).catch((e: any) => { warn('caisse.invalid_token', { reason: e?.code }); throw new HttpError(DEFINITIVE_TOKEN_ERRORS.has(e?.code) ? 401 : 503, DEFINITIVE_TOKEN_ERRORS.has(e?.code) ? 'invalid_token' : 'auth_unavailable'); });
  if (await sessionRevoked(dec.uid, dec.auth_time)) throw new HttpError(401, 'invalid_token');
  bindUser(dec.uid);
  // Double authentification : vérifiée ICI, côté serveur, pour toutes les routes de la caisse (sauf celles qui servent justement à la saisir).
  const mfa = await mfaState(dec.uid); const mfaOk = !mfa.on || await mfaPassed(dec.uid, dec.auth_time);
  if (!mfaOk && opt.mfa !== false) throw new HttpError(403, 'mfa_required');
  let s = (await shopRef(dec.uid).get()).data() as Shop | undefined;
  // Compte de test : formule Business sans paiement, uniquement pour l'e-mail désigné ET confirmé (impossible à usurper avec un e-mail non confirmé).
  if (s && dec.email && dec.email_verified && isTesterEmail(String(dec.email)) && (s.plan !== 'business' || (s.subUntil ?? 0) < Date.now() + 30 * 86400_000)) { const g = { plan: 'business' as const, subUntil: Date.now() + 400 * 86400_000, tester: true }; await shopRef(dec.uid).update(g); s = { ...s, ...g }; }
  return { uid: dec.uid, email: String(dec.email ?? ''), emailVerified: !!dec.email_verified, shop: s ? { ...s, uid: dec.uid } : null, admin: dec.role === 'admin', authTime: dec.auth_time, mfa, mfaOk };
}
export type Need = { sub?: boolean; verified?: boolean };
/** Boutique de l'utilisateur. sub : abonnement actif obligatoire ; verified : e-mail confirmé. */
export async function requireShop(req: Request, need: Need = {}) {
  const a = await requireCaisseUser(req); if (!a.shop) throw new HttpError(403, 'caisse_no_shop'); const s = a.shop;
  if (s.status === 'suspended') throw new HttpError(403, 'caisse_suspended');
  if (need.verified && !a.emailVerified) throw new HttpError(403, 'caisse_verify');
  if (need.sub && !subActive(s)) throw new HttpError(402, 'caisse_subscription_required');
  return { ...a, shop: s };
}
/** Fonction réservée à certaines formules (abonnement actif obligatoire). */
export async function requireFeature(req: Request, f: Feature, need: Need = {}) { const a = await requireShop(req, { ...need, sub: true }); if (!hasFeature(a.shop.plan, f)) throw new HttpError(402, 'caisse_plan_feature'); return a; }
export const guard = (fn: (req: Request, ctx: any) => Promise<Response>) => async (req: Request, ctx: any) => { try { return await fn(req, ctx); } catch (e) { return e instanceof Error && e.name === 'ZodError' ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); } };
export async function createShop(a: Authed, i: { name: string; cc: string; phone: string }) {
  if (a.shop) throw new HttpError(409, 'caisse_exists'); const c = countryOf(i.cc); if (!c) throw new HttpError(400, 'caisse_country');
  const base = slugify(i.name) || 'boutique'; let slug = base;
  for (let n = 0; n < 6; n++) { try { await db.doc(`caisse_slugs/${slug}`).create({ uid: a.uid, createdAt: Date.now() }); break; } catch { if (n === 5) throw new HttpError(409, 'caisse_slug_taken'); slug = `${base}-${Math.random().toString(36).slice(2, 5)}`; } }
  const s: Omit<Shop, 'uid'> = { name: i.name, slug, cc: c.cc, cur: c.cur, phone: i.phone, email: a.email, status: 'active', plan: null, subUntil: 0, balance: 0, orderSeq: 0, catalogOpen: true, createdAt: Date.now() };
  await shopRef(a.uid).create({ ...s, createdServerAt: FieldValue.serverTimestamp() }); return { ...s, uid: a.uid } as Shop;
}
export const shopView = (s: Shop, emailVerified = true) => ({ tester: !!s.tester, waAuto: s.waAuto === true, brandColor: s.brandColor ?? null, welcome: s.welcome ?? null, features: subActive(s) ? (planOf(s.plan)?.features ?? []) : [], name: s.name, slug: s.slug, cc: s.cc, cur: s.cur, label: s.cur === 'XOF' ? 'FCFA' : 'NGN', phone: s.phone, email: s.email, status: s.status, plan: s.plan, subUntil: s.subUntil, subActive: subActive(s), balance: s.balance, catalogOpen: s.catalogOpen !== false, payout: s.payout ?? null, payoutLockedUntil: s.payoutChangedAt ? s.payoutChangedAt + 24 * 3600_000 : 0, emailVerified, plans: undefined });
export { COUNTRIES, planOf };
