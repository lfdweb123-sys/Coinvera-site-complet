import { methodsFor, type Method as CoinveraMethod } from '../collect';
import { fiatSettings } from '../fiat/settings';
import { liveRate } from '../fiat/rates';
import { bufferOf, FIAT_DEFAULTS, type FiatCur } from '../fiat/quote';
// Carte bancaire et crypto de Coinvera dans la caisse : mêmes prestataires que la page de paiement Coinvera, l'argent arrive sur les comptes de Coinvera (jamais chez le marchand).
// Ces paiements sont en dollars : le client paie l'équivalent du montant affiché en monnaie locale, avec le même coussin de change que les autres conversions du site.
export const ONLINE_WATCH_MS = 7 * 24 * 3600_000;   // un paiement tardif reste surveillé (et crédité) pendant 7 jours
export const ONLINE = {
  cv_card: { kind: 'card', name: 'Carte bancaire (paiement en dollars)' },
  cv_crypto: { kind: 'crypto', name: 'Crypto-monnaie (USDT, Bitcoin et autres)' },
} as const satisfies Record<string, { kind: CoinveraMethod; name: string }>;
export type OnlineId = keyof typeof ONLINE;
export const isOnline = (id: unknown): id is OnlineId => typeof id === 'string' && Object.hasOwn(ONLINE, id);
/** Montant en dollars (au centime, arrondi au-dessus) correspondant à un montant local. */
export async function usdFor(local: number, cur: FiatCur): Promise<number> {
  let s = FIAT_DEFAULTS; try { s = { ...FIAT_DEFAULTS, ...(await fiatSettings()) }; } catch { /* valeurs par défaut */ }
  const rate = await liveRate(cur);
  return Math.ceil((local * (10_000 + bufferOf(s, cur))) / rate / 100 - 1e-9) / 100;
}
export const onlineAvailable = (id: OnlineId, usd: number) => usd >= 1 && methodsFor('live', usd).includes(ONLINE[id].kind);
/** Moyens en dollars proposés pour ce montant. Sans taux de change ou sans clé prestataire : aucun (les autres moyens restent affichés). */
export async function onlineViews(local: number, cur: FiatCur) {
  let usd: number; try { if (!methodsFor('live', 1000).length) return []; usd = await usdFor(local, cur); } catch { return []; }
  return (Object.keys(ONLINE) as OnlineId[]).filter(id => onlineAvailable(id, usd)).map(id => ({ id, name: ONLINE[id].name, flow: 'online', min: 0, otpLabel: null, phone: false, dial: null, usd }));
}
