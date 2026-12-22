import { methodsFor, type Method as CoinveraMethod } from '../collect';
import { fiatSettings } from '../fiat/settings';
import { liveRate } from '../fiat/rates';
import { bufferOf, FIAT_DEFAULTS, type FiatCur } from '../fiat/quote';
import type { Costs } from './config';
// Carte bancaire et crypto de Coinvera dans la caisse : mêmes prestataires que la page de paiement Coinvera, l'argent arrive sur les comptes de Coinvera (jamais chez le marchand).
// Ces paiements sont en dollars : le client paie les frais du prestataire, la conversion et le coussin de change en plus du montant à recevoir.
export const ONLINE_WATCH_MS = 7 * 24 * 3600_000;   // un paiement tardif reste surveillé (et crédité) pendant 7 jours
export const ONLINE = {
  cv_card: { kind: 'card', name: 'Carte bancaire (paiement en dollars)' },
  cv_crypto: { kind: 'crypto', name: 'Crypto-monnaie (USDT, Bitcoin et autres)' },
} as const satisfies Record<string, { kind: CoinveraMethod; name: string }>;
export type OnlineId = keyof typeof ONLINE;
export const isOnline = (id: unknown): id is OnlineId => typeof id === 'string' && Object.hasOwn(ONLINE, id);
type Settings = { costs: Costs };
export type Quote = { usd: number; amount: number; minNetUsd: number };
/** Ce que Coinvera doit recevoir : `local` (commande, commission comprise, à convertir) ou `usd` (abonnement, déjà en dollars). */
export type Net = { local: number } | { usd: number };
/** Prix en dollars (au centime supérieur) : montant à recevoir + conversion et variation du change, puis frais du prestataire. */
export async function quoteOnline(id: OnlineId, net: Net, cur: FiatCur, st: Settings): Promise<Quote> {
  let f = FIAT_DEFAULTS; try { f = { ...FIAT_DEFAULTS, ...(await fiatSettings()) }; } catch { /* valeurs par défaut */ }
  const rate = await liveRate(cur), c = st.costs;
  const conv = 'local' in net ? c.conversionBps : 0, buffer = 'local' in net ? bufferOf(f, cur) : 0;   // un abonnement est affiché et encaissé en dollars : aucune conversion
  const base = 'local' in net ? net.local / rate : net.usd;
  const fee = id === 'cv_card' ? c.cvCardBps : c.cryptoBps, fixed = id === 'cv_card' ? c.cvCardFixedCents / 100 : 0;
  const usd = Math.ceil(((base * (1 + (conv + buffer) / 10_000) + fixed) * 100 * 10_000) / (10_000 - fee) - 1e-7) / 100;
  return { usd, amount: Math.ceil(usd * rate), minNetUsd: base * (1 + conv / 10_000) };
}
export const onlineAvailable = (id: OnlineId, usd: number) => usd >= 1 && methodsFor('live', usd).includes(ONLINE[id].kind);
/** Moyens en dollars proposés pour ce montant. Sans taux de change ou sans clé prestataire : aucun (les autres moyens restent affichés). */
export async function onlineViews(net: Net, cur: FiatCur, st: Settings) {
  if (!methodsFor('live', 1000).length) return [];
  const out = [];
  for (const id of Object.keys(ONLINE) as OnlineId[]) {
    let q: Quote; try { q = await quoteOnline(id, net, cur, st); } catch { return []; }
    if (onlineAvailable(id, q.usd)) out.push({ id, name: ONLINE[id].name, flow: 'online', min: 0, otpLabel: null, phone: false, dial: null, usd: q.usd, pay: q.amount });
  }
  return out;
}
