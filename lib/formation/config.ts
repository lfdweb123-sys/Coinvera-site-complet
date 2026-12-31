// Tarifs de la création d'entreprise, réglés dans l'administration par pays et type. Jamais sous 600 €, et Coinvera garde au moins 1 % du prix.
import { db } from '../firebase-admin';
import { perUsd } from '../tv/fx';
export const MIN_EUR = 600;
export type Offer = { active: boolean; officialEur: number; providerEur: number; coinveraEur: number; delay: string };
export type FormationConfig = { on: boolean; offers: Record<string, Offer> };
export const formationRef = () => db.doc('formation_settings/config');
export async function formationConfig(): Promise<FormationConfig> { const d = (await formationRef().get()).data(); return { on: !!d?.on, offers: d?.offers ?? {} }; }
/** Prix d'une offre : null si elle n'est pas vendable (coût du prestataire non renseigné = on ne devine pas). */
export function priceEur(c: FormationConfig, id: string) {
  const o = c.offers[id];
  if (!c.on || !o?.active || !(o.providerEur > 0)) return null;
  const costs = (o.officialEur || 0) + o.providerEur;
  const total = Math.ceil(Math.max(MIN_EUR, costs + (o.coinveraEur || 0), costs / 0.99));
  return { totalEur: total, officialEur: o.officialEur || 0, serviceEur: total - (o.officialEur || 0), costEur: costs, delay: o.delay || '' };
}
export async function priceUnits(c: FormationConfig, id: string) {
  const p = priceEur(c, id); if (!p) return null;
  const rate = await perUsd('EUR');   // euros pour 1 dollar (taux le plus prudent)
  return { ...p, units: Math.ceil(p.totalEur / rate * 1e6), costUnits: Math.ceil(p.costEur / rate * 1e6) };
}
