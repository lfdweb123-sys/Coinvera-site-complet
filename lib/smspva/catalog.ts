import { getAllServicePrices, getCountryNumberCountsCompact, getServicePrice, Voice } from './activation';
import { SpvError } from './api';
// Catalogue public et prix de l'Activation V2. Les prix de SMSPVA sont en USD ; le prix vendu = prix SMSPVA + marge (SMSPVA_MARKUP_BPS, défaut 20000 = +200 %, comme ProxNum), arrondi AU-DESSUS.
// Calcul en entiers (1 USD = 1 000 000 unités) : jamais de flottant dans la comptabilité.
export const markupBps = () => { const n = Number(process.env.SMSPVA_MARKUP_BPS); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 20000; };
/** Prix SMSPVA (nombre ou texte, en USD) → unités ; null si illisible ou nul. */
export const toUnitsOrNull = (v: unknown): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN; return Number.isFinite(n) && n > 0 ? Math.round(n * 1e6) : null; };
/** Montant facturé à l'utilisateur, en unités. */
export const chargeFor = (providerUnits: number, bps = markupBps()) => Math.ceil((providerUnits * (10000 + bps)) / 10000);

const fr = (() => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }); } catch { return null; } })();
export const countryName = (iso: string) => { try { return (iso && fr?.of(iso.toUpperCase())) || iso; } catch { return iso; } };
const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(k: string, ttlMs: number, f: () => Promise<T>): Promise<T> { const h = cache.get(k); if (h && Date.now() - h.at < ttlMs) return h.v as T; const v = await f(); cache.set(k, { at: Date.now(), v }); return v; }
export const clearCache = () => cache.clear();

export type CatalogService = { code: string; name: string; countries: number };
export type CatalogCountry = { country: string; name: string; priceUsd: string };
/** Tous les services et, pour chacun, les pays avec le prix vendu (marge comprise). Une seule requête SMSPVA, mise en cache 5 minutes. */
const all = (voice: Voice) => cached('prices_' + voice, 5 * 60_000, async () => {
  const rows = await getAllServicePrices(voice || undefined); const services = new Map<string, { name: string; countries: Map<string, number> }>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const p = toUnitsOrNull(r?.price); if (!r?.service || !r?.country || p === null) continue;
    const s = services.get(r.service) ?? { name: String(r.serviceDescription || r.service), countries: new Map() }; s.countries.set(String(r.country).toUpperCase(), p); services.set(r.service, s);
  }
  return services;
});
export async function listServices(voice: Voice = 0): Promise<CatalogService[]> {
  const m = await all(voice); return [...m].map(([code, s]) => ({ code, name: s.name, countries: s.countries.size })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
export async function listCountries(service: string, voice: Voice = 0): Promise<CatalogCountry[]> {
  const s = (await all(voice)).get(service); if (!s) return [];
  return [...s.countries].map(([country, p]) => ({ country, name: countryName(country), priceUsd: (chargeFor(p) / 1e6).toFixed(2) })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
export type Availability = { total: number; operators: { name: string; count: number; rating: number | null }[] };
/** Numéros libres d'un pays pour un service (comptes « compact » de SMSPVA, cache de 60 s côté SMSPVA). 9999 = quantité inconnue, probablement illimitée ; les comptes négatifs sont ignorés. */
export async function availability(country: string, service: string): Promise<Availability> {
  const rows = await getCountryNumberCountsCompact(country); const operators: Availability['operators'] = []; let total = 0;
  for (const r of Array.isArray(rows) ? rows : []) { const n = Number(r?.Services?.[service]) || 0; if (n < 1) continue; operators.push({ name: String(r.Operator), count: n, rating: typeof r.ServiceRatings?.[service] === 'number' ? r.ServiceRatings[service] : typeof r.Rating === 'number' ? r.Rating : null }); total += n; }
  return { total, operators: operators.sort((a, b) => b.count - a.count) };
}
const opPrice = (v: unknown): number | null => (v && typeof v === 'object' ? toUnitsOrNull((v as any).price ?? (v as any).p ?? (v as any).cost) : toUnitsOrNull(v));
/** Prix EN DIRECT juste avant la réservation d'argent : prix SMSPVA en unités (de l'opérateur choisi si précisé) et montant à débiter. */
export async function quote(country: string, service: string, operator?: string, voice: Voice = 0) {
  const d = await getServicePrice(country, service, voice || undefined); let providerUnits = toUnitsOrNull(d?.price);
  if (operator && operator !== 'any') { providerUnits = opPrice((d?.priceByOperators ?? {})[operator]); if (providerUnits === null) throw new SpvError('bad_request', true, 0, 'operator_price_unavailable'); }
  if (providerUnits === null) throw new SpvError('bad_request', true, 0, 'price_unavailable');
  return { providerUnits, chargeUnits: chargeFor(providerUnits), bps: markupBps(), serviceName: String(d?.serviceDescription || service) };
}
