// Calcul d'un retrait mobile money. Principe : tout est à la charge de l'utilisateur et la plateforme garde au moins 1 % net.
// Sur le montant retiré du solde : la commission (au moins 1 %) + un fixe reviennent à la plateforme ; le reste, converti au taux le plus bas, doit couvrir
// le montant envoyé, les frais de payout FeexPay (débités en plus de notre solde FeexPay) et le coussin de change.
export const MOMO_DEFAULTS = { enabled: true, mode: 'manual' as 'manual' | 'auto', marginBps: 200, fixedUsd: 0.25, feeBps: 300, bufferBps: 150, minUsd: 5, maxUsd: 500 };
export type MomoSettings = typeof MOMO_DEFAULTS;
export const MOMO_LIMITS = { marginBps: [100, 3000], fixedUsd: [0, 50], feeBps: [0, 2000], bufferBps: [0, 3000], minUsd: [1, 1000], maxUsd: [5, 10000] } as const;
export function sanitizeMomo(raw: Record<string, any> | undefined): MomoSettings {
  const out: any = { ...MOMO_DEFAULTS, enabled: raw?.enabled !== false, mode: raw?.mode === 'auto' ? 'auto' : 'manual' };
  for (const k of Object.keys(MOMO_LIMITS) as (keyof typeof MOMO_LIMITS)[]) { const v = Number(raw?.[k]); const [lo, hi] = MOMO_LIMITS[k]; if (raw?.[k] !== undefined && raw?.[k] !== '' && Number.isFinite(v)) out[k] = Math.min(hi, Math.max(lo, v)); }
  if (out.minUsd > out.maxUsd) out.minUsd = out.maxUsd;
  return out;
}
/** amountUnits : montant débité du solde (1e-6 USD). Renvoie la commission (unités) et le montant local entier envoyé (arrondi à l'inférieur). */
export function momoQuote(amountUnits: number, rate: number, s: MomoSettings): { feeUnits: number; local: number } {
  if (!(rate > 0) || !Number.isFinite(rate) || !Number.isInteger(amountUnits) || amountUnits <= 0) throw new Error('bad_quote_input');
  const feeUnits = Math.ceil((amountUnits * s.marginBps) / 10_000) + Math.round(s.fixedUsd * 1e6);
  const net = amountUnits - feeUnits; if (net <= 0) return { feeUnits, local: 0 };
  const local = (BigInt(net) * BigInt(Math.round(rate * 1e6)) * BigInt(10_000 - s.bufferBps)) / (1_000_000_000_000n * BigInt(10_000 + s.feeBps));
  return { feeUnits, local: Number(local) };
}
