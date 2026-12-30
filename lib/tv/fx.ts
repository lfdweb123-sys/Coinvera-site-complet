// Conversion d'un montant local en dollars pour le prix : deux sources, on retient le taux le plus BAS (coût en dollars le plus élevé, donc jamais à perte).
// Sources en désaccord de plus de 5 %, ou indisponibles depuis plus d'une heure : on refuse de vendre plutôt que de deviner.
import { HttpError } from '../auth';
const SOURCES = ['https://open.er-api.com/v6/latest/USD', 'https://api.exchangerate-api.com/v4/latest/USD'];
let cache: { t: number; r: Record<string, number>[] } | null = null;
export const _resetFx = () => { cache = null; };
export async function perUsd(currency: string): Promise<number> {
  if (currency === 'USD') return 1;
  if (!cache || Date.now() - cache.t > 600_000) {
    const got = await Promise.allSettled(SOURCES.map(async u => { const r = await fetch(u, { signal: AbortSignal.timeout(6000), cache: 'no-store' }); if (!r.ok) throw new Error('http'); const j = await r.json(); const rates = j?.rates ?? j?.conversion_rates; if (!rates) throw new Error('empty'); return rates as Record<string, number>; }));
    const ok = got.flatMap(g => (g.status === 'fulfilled' ? [g.value] : []));
    if (ok.length) cache = { t: Date.now(), r: ok };
  }
  const v = cache && Date.now() - cache.t <= 3_600_000 ? cache.r.map(x => Number(x[currency])).filter(x => Number.isFinite(x) && x > 0) : [];
  if (!v.length || Math.max(...v) / Math.min(...v) > 1.05) throw new HttpError(503, 'fx_unavailable');
  return Math.min(...v);
}
