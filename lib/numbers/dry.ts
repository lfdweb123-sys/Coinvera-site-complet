import { db } from '../firebase-admin';
// Pays « à sec » : 5sim affiche du stock dans /guest/prices mais refuse l'achat (« no free phones ») chez tous les opérateurs.
// On s'en souvient 5 minutes : le catalogue l'affiche épuisé et l'achat est refusé avant toute réservation d'argent.
const col = 'fivesim_dry', DRY_MS = 5 * 60_000;
export async function markDry(service: string, country: string) { await db.doc(`${col}/${service}_${country}`).set({ service, country, until: Date.now() + DRY_MS, at: Date.now() }); }
export async function dryCountries(service: string): Promise<Set<string>> {
  const s = await db.collection(col).where('service', '==', service).get(); const now = Date.now();
  return new Set(s.docs.map(d => d.data()).filter(d => Number(d.until) > now).map(d => String(d.country)));
}
