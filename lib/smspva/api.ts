import { HttpError } from '../auth';
import { warn } from '../log';
// Couche HTTP commune aux trois API SMSPVA (https://docs.smspva.com). Serveur uniquement : la clé ne quitte jamais le serveur (variable SMSPVA_API_KEY).
//   Activation V2   : https://api.smspva.com/activation/…        clé dans l'en-tête « apikey » ; le corps porte « statusCode » (200 = succès) ; HTTP 202 = résultat pas encore prêt.
//   Location        : https://smspva.com/api/rent.php?method=…   clé dans le paramètre « apikey » ; JSON « status » : 1 succès, 0 échec (même avec HTTP 200), texte dans « msg ».
//   E-mail privés   : https://smspva.com/api/rent_email.php?method=…   « status » : 1 succès, 0 erreur, 2 aucune boîte disponible à la création ; détail dans msg / errormsg / errorid.
// Règle de sécurité : AUCUNE nouvelle tentative automatique. Une opération qui débite ou change un état (achat, prolongation, restauration) dont l'issue est incertaine
// (délai dépassé, 5xx, réponse illisible) lève une erreur « non définitive » : l'appelant doit alors vérifier avant de rembourser ou de rejouer.
export const ACTIVATION_BASE = 'https://api.smspva.com';
export const RENTAL_URL = 'https://smspva.com/api/rent.php';
export const EMAIL_URL = 'https://smspva.com/api/rent_email.php';

export type SpvCode = 'provider_unauthorized' | 'provider_busy' | 'provider_balance' | 'provider_limited' | 'provider_unavailable' | 'bad_request' | 'order_not_found' | 'order_closed'
  | 'no_free_phones' | 'reuse_unavailable' | 'sms_pending' | 'number_not_ready' | 'phone_not_ready' | 'provider_error' | 'no_mailbox' | 'unknown';
/** definitive = on est certain que la demande n'a PAS été exécutée. Faux = issue incertaine : vérifier avant de rembourser. `detail` = texte du prestataire (journaux seulement, jamais montré à l'utilisateur). */
export class SpvError extends Error {
  constructor(public code: SpvCode, public definitive: boolean, public httpStatus = 0, public detail = '', public retryAfter = 0) { super(code); }
}
/** Texte réel de l'erreur renvoyée par SMSPVA (statut HTTP, type, description), nettoyé (jamais la clé API) et tronqué : affiché tel quel pour le diagnostic. */
export function providerText(e: unknown): string {
  if (!(e instanceof SpvError)) return '';
  const raw = (e.detail || '').replace(/(apikey|partnerkey|partner_key)\s*[=:]\s*\S+/gi, '$1=***');
  const key = process.env.SMSPVA_API_KEY?.trim(); const clean = key ? raw.split(key).join('***') : raw;
  const t = [e.httpStatus ? `HTTP ${e.httpStatus}` : '', clean.replace(/^\d{3}\s+/, '')].filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim();
  return (t || e.code).slice(0, 300);
}
export const apiKey = () => { const k = process.env.SMSPVA_API_KEY?.trim().replace(/^["']|["']$/g, '').trim(); if (!k) throw new HttpError(503, 'smspva_disabled'); return k; };
export const smspvaEnabled = () => !!process.env.SMSPVA_API_KEY?.trim();

export type Query = Record<string, string | number | boolean | undefined>;
const qs = (u: URL, q: Query = {}) => { for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') u.searchParams.set(k, String(v)); return u; };
const seg = (s: string | number) => encodeURIComponent(String(s));
export { seg };

async function send(url: URL, init: RequestInit): Promise<{ http: number; j: any; text: string }> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000), cache: 'no-store', redirect: 'manual' }); }
  catch (e) { warn('smspva.unreachable', { path: url.pathname, method: url.searchParams.get('method') ?? undefined, message: (e as Error).message }); throw new SpvError('provider_unavailable', false); }
  const text = (await res.text().catch(() => '')).trim(); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { j = null; }
  return { http: res.status, j, text };
}

// ---------------------------------------------------------------------------------------------- Activation V2
export type ActRes = { http: number; j: any };
export async function act(method: 'GET' | 'POST' | 'PUT', path: string, o: { query?: Query; partnerKey?: string } = {}): Promise<ActRes> {
  const headers: Record<string, string> = { apikey: apiKey(), Accept: 'application/json' }; if (o.partnerKey) headers.partnerkey = o.partnerKey;
  const r = await send(qs(new URL(ACTIVATION_BASE + path), o.query), { method, headers });
  if (r.http >= 300 && r.http < 400) warn('smspva.redirect', { path, status: r.http });
  return { http: r.http, j: r.j };
}
export const actOk = (r: ActRes) => r.http === 200 && !!r.j && typeof r.j === 'object' && !r.j.error && (r.j.statusCode === undefined || r.j.statusCode === 200);
const errType = (r: ActRes) => String(r.j?.error?.type ?? ''), errText = (r: ActRes) => String(r.j?.error?.description ?? '');
/** Erreur d'une réponse Activation V2 non réussie. `op` : « buy » = achat d'un numéro (501/502 = aucun numéro, rien n'a été délivré) ; sinon 501/503/5xx laissent un doute. */
export function actFailure(r: ActRes, op: 'buy' | 'other' = 'other'): SpvError {
  const s = r.http, t = errType(r), d = `${s} ${t} ${errText(r)}`.trim();
  if (s === 202) {
    if (t === 'SMS_NOT_YET_RECEIVED' || /SMS_NOT_YET/i.test(t)) return new SpvError('sms_pending', true, 202, d);
    if (t === 'NUMBER_NOT_READY') return new SpvError('number_not_ready', true, 202, d, Number(r.j?.retryAfter) || 30);
    if (t === 'PHONE_NOT_READY') return new SpvError('phone_not_ready', true, 202, d, 5);
    return new SpvError('sms_pending', true, 202, d);   // « le résultat n'est pas prêt » est le sens de 202 pour toutes les méthodes d'attente
  }
  if (s === 400 || s === 401 || s === 403) return new SpvError('provider_unauthorized', true, s, d);
  if (s === 402) return new SpvError('provider_busy', true, s, d);   // limite de débit : refusée avant exécution
  if (s === 405) return new SpvError('bad_request', true, s, d);
  if (s === 406 || s === 404) return new SpvError('order_not_found', true, s, d);
  if (s === 407) return new SpvError('provider_balance', true, s, d);
  if (s === 409) return new SpvError('reuse_unavailable', true, s, d);
  if (s === 410) return new SpvError('order_closed', true, s, d);
  if (s === 411) return new SpvError('provider_limited', true, s, d);
  if (op === 'buy' && (s === 501 || s === 502)) return new SpvError('no_free_phones', true, s, d);
  if (s >= 500) return new SpvError('provider_unavailable', false, s, d);
  return new SpvError('unknown', false, s, d);
}
/** Appel Activation V2 qui lève une SpvError si la réponse n'est pas un succès. */
export async function actCall(method: 'GET' | 'POST' | 'PUT', path: string, o: { query?: Query; partnerKey?: string; op?: 'buy' | 'other' } = {}): Promise<any> {
  const r = await act(method, path, o); if (actOk(r)) return r.j.data ?? r.j; throw actFailure(r, o.op);
}

// ---------------------------------------------------------------------------------------------- Location et e-mails (même schéma : method + apikey en paramètres de l'URL)
export type RentRes = { http: number; j: any };
async function family(base: string, method: string, q: Query, auth: boolean | 'optional'): Promise<RentRes> {
  const u = qs(new URL(base), { ...q, method }); if (auth === true || (auth === 'optional' && process.env.SMSPVA_API_KEY?.trim())) u.searchParams.set('apikey', apiKey());
  const r = await send(u, { method: 'GET', headers: { Accept: 'application/json' } }); return { http: r.http, j: r.j };
}
export const rentRaw = (method: string, q: Query = {}, auth: boolean | 'optional' = true) => family(RENTAL_URL, method, q, auth);
export const emailRaw = (method: string, q: Query = {}, auth: boolean | 'optional' = true) => family(EMAIL_URL, method, q, auth);
const msgOf = (j: any) => String(j?.msg ?? j?.errormsg ?? j?.message ?? '');
/** Location : succès = HTTP 200 ET status 1. status 0 = échec applicatif définitif (texte dans msg). Réponse illisible, 5xx : issue incertaine. */
export function rentFailure(r: RentRes): SpvError {
  const d = `${r.http} ${msgOf(r.j)}`.trim();
  if (r.http === 401 || r.http === 403) return new SpvError('provider_unauthorized', true, r.http, d);
  if (r.http === 202) { const t = String(r.j?.error?.type ?? r.j?.code ?? ''); return t === 'NUMBER_NOT_READY' ? new SpvError('number_not_ready', true, 202, d, Number(r.j?.retryAfter) || 30) : new SpvError('phone_not_ready', true, 202, d, 5); }
  if (r.http === 200 && r.j && Number(r.j.status) === 0) {
    const m = msgOf(r.j);
    if (/nonumbers|no numbers/i.test(m)) return new SpvError('no_free_phones', true, 200, d);
    if (/balance|funds/i.test(m)) return new SpvError('provider_balance', true, 200, d);
    if (/not found|incorrect order id|incorrect id/i.test(m)) return new SpvError('order_not_found', true, 200, d);
    if (/api ?key|auth/i.test(m)) return new SpvError('provider_unauthorized', true, 200, d);
    return new SpvError('provider_error', true, 200, d);
  }
  if (r.http === 429) return new SpvError('provider_busy', true, 429, d);
  return new SpvError('provider_unavailable', false, r.http, d);
}
export async function rentCall(method: string, q: Query = {}, auth: boolean | 'optional' = true): Promise<any> {
  const r = await rentRaw(method, q, auth); if (r.http === 200 && r.j && Number(r.j.status) === 1) return r.j; throw rentFailure(r);
}
/** E-mails : status 1 succès, 0 erreur (msg, errormsg, errorid), 2 = aucune boîte disponible (création). */
export function emailFailure(r: RentRes): SpvError {
  const d = `${r.http} ${msgOf(r.j)} ${r.j?.errorid ?? ''}`.trim();
  if (r.http === 401 || r.http === 403) return new SpvError('provider_unauthorized', true, r.http, d);
  if (r.http === 200 && r.j && Number(r.j.status) === 2) return new SpvError('no_mailbox', true, 200, d);
  if (r.http === 200 && r.j && Number(r.j.status) === 0) {
    const m = msgOf(r.j);
    if (/balance|funds/i.test(m)) return new SpvError('provider_balance', true, 200, d);
    if (/not found|incorrect/i.test(m)) return new SpvError('order_not_found', true, 200, d);
    return new SpvError('provider_error', true, 200, d);
  }
  if (r.http === 429) return new SpvError('provider_busy', true, 429, d);
  return new SpvError('provider_unavailable', false, r.http, d);
}
export async function emailCall(method: string, q: Query = {}, auth: boolean | 'optional' = true): Promise<any> {
  const r = await emailRaw(method, q, auth); if (r.http === 200 && r.j && Number(r.j.status) === 1) return r.j; throw emailFailure(r);
}
