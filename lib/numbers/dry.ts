import { db } from '../firebase-admin';
// Pays « à sec » : 5sim affiche du stock dans /guest/prices mais refuse l'achat (« no free phones ») chez tous les opérateurs.
// On s'en souvient 5 minutes : le catalogue l'affiche épuisé et l'achat est refusé avant toute réservation d'argent.
const col = 'fivesim_dry', DRY_MS = 5 * 60_000;
export async function markDry(service: string, country: string) { await db.doc(`${col}/${service}_${country}`).set({ service, country, until: Date.now() + DRY_MS, at: Date.now() }); }
export async function dryCountries(service: string): Promise<Set<string>> {
  const s = await db.collection(col).where('service', '==', service).get(); const now = Date.now();
  return new Set(s.docs.map(d => d.data()).filter(d => Number(d.until) > now).map(d => String(d.country)));
}
/** Tous les pays en rupture (tous services), lus en direct : le catalogue public est mis en cache 5 min côté CDN, cette liste non. */
export async function dryAll(): Promise<Record<string, string[]>> {
  const s = await db.collection(col).where('until', '>', Date.now()).get(); const out: Record<string, string[]> = {};
  for (const d of s.docs) { const x = d.data(); (out[String(x.service)] ??= []).push(String(x.country)); }
  return out;
}
