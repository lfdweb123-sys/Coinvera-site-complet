// Réglages du traducteur d'appels (administration). La clé du service de traduction est stockée chiffrée et ne quitte jamais le serveur.
import { db } from '../firebase-admin';
import { sellUnits } from '../comms/pricing';
export type Plan = { id: string; name: string; minutes: number; days: number; priceUsd: number };
export type TranslateConfig = { on: boolean; phoneOn: boolean; openaiKeyEnc: string; perMinuteUsd: number; streamUsd: number; marginBps: number; minMarginUsd: number; callerId: string; maxRateUsd: number; plans: Plan[] };
export const DEFAULTS: TranslateConfig = { on: false, phoneOn: false, openaiKeyEnc: '', perMinuteUsd: 0.034, streamUsd: 0.004, marginBps: 3000, minMarginUsd: 0.01, callerId: '', maxRateUsd: 0.6, plans: [] };
export const translateRef = () => db.doc('translate_settings/config');
export async function translateConfig(): Promise<TranslateConfig> { return { ...DEFAULTS, ...((await translateRef().get()).data() ?? {}) }; }
export const ready = (c: TranslateConfig) => c.on && !!c.openaiKeyEnc && c.perMinuteUsd > 0;
/** Une minute d'appel = deux sens de traduction. La marge ne descend jamais sous 1 %. */
export function minutePrice(c: TranslateConfig) {
  const cost = Math.ceil(2 * c.perMinuteUsd * 1e6);
  return { cost, sell: Math.max(sellUnits(cost, c.marginBps, c.minMarginUsd), Math.ceil(cost / 0.99)) };
}
/** Une minute de téléphone pour un des deux correspondants (tarif de la destination + transport du son). */
export function carrierPrice(c: TranslateConfig, rateUsd: number) {
  const cost = Math.ceil((rateUsd + c.streamUsd) * 1e6);
  return { cost, sell: Math.max(sellUnits(cost, c.marginBps, c.minMarginUsd), Math.ceil(cost / 0.99)) };
}
/** Un forfait n'est vendu que s'il couvre son coût avec au moins 1 % de marge. */
export const planCost = (c: TranslateConfig, p: Plan) => p.minutes * minutePrice(c).cost;
export const sellablePlans = (c: TranslateConfig) => c.plans.filter(p => p.minutes > 0 && Math.round(p.priceUsd * 1e6) >= Math.ceil(planCost(c, p) / 0.99));
