// Achat et vente de cryptomonnaies chez Transak (docs.transak.com). Les fonds vont directement du client au fournisseur : jamais par le portefeuille Coinvera.
// Le taux, les frais, l'identité (KYC) et le paiement sont gérés par la page du fournisseur ; Coinvera suit seulement l'état des ordres.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc, dec } from '../apikey';
import { notify } from '../audit';
import { warn } from '../log';
import { SITE } from '../site';

export type ExConfig = { on: boolean; apiKey: string; apiSecretEnc: string };
export const exRef = () => db.doc('transak_settings/config');
const tokenRef = () => db.doc('transak_settings/token');
export async function exConfig(): Promise<ExConfig> { return { on: false, apiKey: '', apiSecretEnc: '', ...((await exRef().get()).data() ?? {}) }; }
export const exReady = (c: ExConfig) => c.on && !!c.apiKey && !!c.apiSecretEnc;

async function call(url: string, init: RequestInit, tag: string): Promise<any> {
  let r: Response;
  try { r = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(20_000) }); } catch { warn('exchange.network', { tag }); throw new HttpError(502, 'exchange_unavailable'); }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) { warn('exchange.http', { tag, status: r.status }); throw new HttpError(502, 'exchange_unavailable'); }
  return j;
}

/** Jeton partenaire valable 7 jours. En redemander un annule le précédent : il est donc partagé en base, et l'ancien est gardé pour vérifier les notifications déjà parties. */
export async function accessToken(c: ExConfig) {
  const cur = (await tokenRef().get()).data();
  if (cur?.tokenEnc && cur.apiKey === c.apiKey && cur.expiresAt - Date.now() > 3_600_000) return dec(cur.tokenEnc);
  const j = await call('https://api.transak.com/partners/api/v2/refresh-token', { method: 'POST', headers: { 'x-api-key': c.apiKey, 'api-secret': dec(c.apiSecretEnc), 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: c.apiKey }) }, 'token');
  const t = String(j?.data?.accessToken ?? ''); if (!t) throw new HttpError(502, 'exchange_unavailable');
  const exp = Number(j.data.expiresAt) > 0 ? Number(j.data.expiresAt) * 1000 : Date.now() + 6 * 86_400_000;
  await tokenRef().set({ tokenEnc: enc(t), expiresAt: exp, apiKey: c.apiKey, previousEnc: cur?.tokenEnc ?? '' });
  return t;
}

export type Side = 'BUY' | 'SELL';
export const exchangeRef = (id: string) => db.doc(`exchange_orders/${id}`);
/** Ouvre une session à usage unique (valable 5 minutes) et enregistre la référence qui permettra de suivre l'ordre. */
export async function startSession(u: { uid: string; email: string }, side: Side, ip: string) {
  const c = await exConfig(); if (!exReady(c)) throw new HttpError(503, 'exchange_disabled');
  const token = await accessToken(c), id = 'cvx_' + crypto.randomBytes(12).toString('hex');
  const j = await call('https://api-gateway.transak.com/api/v2/auth/session', { method: 'POST', headers: { 'x-api-key': c.apiKey, 'access-token': token, 'x-user-ip': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify({ widgetParams: { apiKey: c.apiKey, referrerDomain: new URL(SITE).hostname, partnerOrderId: id, partnerCustomerId: u.uid, productsAvailed: side, email: u.email } }) }, 'session');
  const url = String(j?.data?.widgetUrl ?? '');
  if (!/^https:\/\/([a-z0-9-]+\.)*transak\.com(\/|\?|$)/.test(url)) throw new HttpError(502, 'exchange_unavailable');
  await exchangeRef(id).set({ merchantId: u.uid, side, status: 'pending', providerId: '', createdAtMs: Date.now() });
  return url;
}

export type Status = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
const MAP: Record<string, Status> = { AWAITING_PAYMENT_FROM_USER: 'pending', PAYMENT_DONE_MARKED_BY_USER: 'processing', PROCESSING: 'processing', PENDING_DELIVERY_FROM_TRANSAK: 'processing', ON_HOLD_PENDING_DELIVERY_FROM_TRANSAK: 'processing', COMPLETED: 'completed', FAILED: 'failed', EXPIRED: 'failed', CANCELLED: 'cancelled', REFUNDED: 'refunded' };
const RANK: Record<Status, number> = { pending: 0, processing: 1, failed: 2, cancelled: 2, completed: 3, refunded: 4 };
const LABEL: Partial<Record<Status, string>> = { completed: 'est terminé.', failed: 'a échoué.', cancelled: 'a été annulé.', refunded: 'a été remboursé.' };

/** Applique l'état d'un ordre reçu du fournisseur. Rejouable ; un état final n'est jamais remplacé par un état antérieur. */
export async function applyOrder(o: any) {
  const id = String(o?.partnerOrderId ?? ''), status = MAP[String(o?.status)];
  if (!/^cvx_[0-9a-f]{24}$/.test(id) || !status) return false;
  const ref = exchangeRef(id), cur = (await ref.get()).data(); if (!cur) return false;
  if (cur.providerId && RANK[status] < RANK[cur.status as Status]) return false;
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null);
  await ref.set({ status, providerId: String(o.id ?? o._id ?? cur.providerId ?? ''), fiatCurrency: String(o.fiatCurrency ?? ''), fiatAmount: num(o.fiatAmount), cryptoCurrency: String(o.cryptoCurrency ?? ''), cryptoAmount: num(o.cryptoAmount), totalFee: num(o.totalFeeInFiat), partnerFeeUsd: num(o.partnerFeeInUsd), updatedAtMs: Date.now() }, { merge: true });
  if (cur.status !== status && LABEL[status]) await notify(cur.merchantId, 'Échange de cryptomonnaie', `Votre ${cur.side === 'BUY' ? 'achat' : 'vente'} ${LABEL[status]}`).catch(e => warn('exchange.notify_failed', { message: (e as Error).message }));
  return true;
}

/** Vérifie la signature (JWT HS256 signé avec le jeton partenaire courant ou précédent) et rend le contenu. */
export function verifyJwt(jwt: string, secrets: string[]) {
  const [h, p, s, extra] = jwt.split('.'); if (!h || !p || !s || extra !== undefined) return null;
  const json = (x: string) => { try { return JSON.parse(Buffer.from(x, 'base64url').toString()); } catch { return null; } };
  if (json(h)?.alg !== 'HS256') return null;
  const got = Buffer.from(s, 'base64url');
  for (const k of secrets) { const want = crypto.createHmac('sha256', k).update(`${h}.${p}`).digest(); if (got.length === want.length && crypto.timingSafeEqual(got, want)) return json(p); }
  return null;
}
export async function webhook(data: string) {
  const t = (await tokenRef().get()).data(), secrets = [t?.tokenEnc, t?.previousEnc].filter(Boolean).map(x => dec(x));
  const body = secrets.length ? verifyJwt(data, secrets) : null;
  if (!body) throw new HttpError(401, 'invalid_signature');
  return applyOrder(body.webhookData);
}

/** Filet de sécurité de la tâche planifiée : relit les ordres récents tant que des demandes restent ouvertes. */
export async function sweepExchange() {
  const c = await exConfig(); if (!exReady(c)) return { open: 0, updated: 0 };
  const since = Date.now() - 7 * 86_400_000;
  const open = (await Promise.all((['pending', 'processing'] as Status[]).map(s => db.collection('exchange_orders').where('status', '==', s).limit(200).get()))).flatMap(x => x.docs).filter(d => d.data().createdAtMs > since);
  if (!open.length) return { open: 0, updated: 0 };
  const token = await accessToken(c), wanted = new Set(open.map(d => d.id)), day = (ms: number) => new Date(ms).toISOString().slice(0, 10); let updated = 0;
  const sides = [...new Set(open.map(d => d.data().side as Side))];
  for (const side of sides) for (const status of ['PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED']) {
    const q = new URLSearchParams({ limit: '100', startDate: day(since), endDate: day(Date.now() + 86_400_000), 'filter[productsAvailed]': JSON.stringify([side]), 'filter[status]': status });
    const j = await call('https://api.transak.com/partners/api/v2/orders?' + q, { headers: { 'x-api-key': c.apiKey, 'access-token': token } }, 'orders').catch(() => null);
    for (const o of j?.data ?? []) if (wanted.has(o.partnerOrderId) && await applyOrder(o)) updated++;
  }
  return { open: open.length, updated };
}
/** Seuls les ordres réellement ouverts chez le fournisseur sont montrés (une page fermée sans rien faire n'est pas un ordre). */
export const view = (id: string, o: FirebaseFirestore.DocumentData) => ({ id, side: o.side as Side, status: o.status as Status, fiatCurrency: o.fiatCurrency, fiatAmount: o.fiatAmount, cryptoCurrency: o.cryptoCurrency, cryptoAmount: o.cryptoAmount, totalFee: o.totalFee, createdAtMs: o.createdAtMs });
