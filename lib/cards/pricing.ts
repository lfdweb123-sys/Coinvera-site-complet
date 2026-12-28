// Modèle de coûts CryptoInfra (USD) et tarifs Coinvera par défaut : les clients couvrent TOUS les frais.
// Pur (sans accès base) : utilisable côté serveur comme dans la page admin.
//
// Règles CryptoInfra (changelog 9.78.0 à 9.89.2, décembre 2026), lues en direct dès que possible :
//  · émission 11 $, fermeture 2 $ (déduite du remboursement), recharge 1,4 % + réseau · alimentation du portefeuille de cartes : gratuite
//  · frais d'usage prélevés sur notre portefeuille (paiement, refus, 3-D Secure, mensuel, DAB, Apple/Google Pay) : refacturés au montant réel + marge
//  · plus de KYC, plus de renouvellement annuel, plus de frais de déblocage.
export const CARD_PROPOSED = {
  issueFlat: 5, issueBps: 250,        // s'ajoute aux frais d'émission lus en direct
  loadFlat: 0.5, loadBps: 300,        // s'ajoute aux frais de recharge lus en direct
  usageMarkupBps: 2000,               // marge sur chaque frais d'usage prélevé par CryptoInfra (2000 = 20 %)
  feeGraceDays: 7,
};
export const USAGE_MARKUP_MIN = 100;  // jamais moins de 1 % de gain
/** Montant refacturé (unités 1e-6 USD) pour un coût réel : arrondi au supérieur, marge d'au moins 1 %. */
export const usagePrice = (costUnits: number, markupBps: number) => Math.ceil((costUnits * (10_000 + Math.max(USAGE_MARKUP_MIN, Number(markupBps) || 0))) / 10_000);

/** Gain estimé (USD) sur un scénario : marge d'émission, marges de recharge et marge sur les frais d'usage (refacturés au réel). */
export function gain(mk: Partial<typeof CARD_PROPOSED>, sc: { opening: number; reloads: number; reload: number; usageFees: number }) {
  const v = { ...CARD_PROPOSED, ...mk };
  const issue = v.issueFlat + (sc.opening * v.issueBps) / 10_000, load = sc.reloads * (v.loadFlat + (sc.reload * v.loadBps) / 10_000);
  const usage = usagePrice(Math.round(sc.usageFees * 1e6), v.usageMarkupBps) / 1e6 - sc.usageFees;
  return { issue, load, usage, total: issue + load + usage };
}

// Lignes de tarifs d'usage lues sur le produit du prestataire : part de la carte (cardholder) + notre part refacturée avec la marge.
const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const f = (x: number) => (Math.ceil(x * 100 - 1e-9) / 100).toFixed(2).replace('.', ',');
export function usageLines(p: Record<string, any> | undefined, markupBps: number): string[] {
  const total = p?.card_fee_total, use = p?.card_use_fee; if (!total) return [];
  const m = Math.max(USAGE_MARKUP_MIN, Number(markupBps) || 0) / 10_000;
  const at = (t: unknown, u: unknown) => { const a = n(t); return a == null ? null : a + (n(u) ?? 0) * m; };
  const out: string[] = [];
  const money = (label: string, k: string) => { const v = at(total[k], use?.[k]); if (v != null && v > 0) out.push(`${label} : ${f(v)} $`); };
  money('Par paiement', 'per_transaction'); money('Par paiement refusé', 'declined_attempt'); money('Par vérification 3-D Secure', 'three_d_secure'); money('Par mois, seulement si la carte a été rechargée ou utilisée', 'monthly_service');
  const atm = at(total.atm_flat, use?.atm_flat), atmPct = at(total.atm_pct, use?.atm_pct); if (atm != null) out.push(`Retrait au distributeur : ${f(atm)} $${atmPct ? ` + ${f(atmPct)} %` : ''}`);
  const fx = at(total.foreign_currency_pct, use?.foreign_currency_pct); if (fx) out.push(`Paiement dans une autre devise : ${f(fx)} %`);
  const w = total.wallet_pay_pct, wu = use?.wallet_pay_pct; if (w) for (const [k, label] of [['apple_pay', 'Apple Pay'], ['google_pay', 'Google Pay'], ['samsung_pay', 'Samsung Pay']]) { const v = at(w[k], wu?.[k]); if (v != null && v > 0) out.push(`${label} : ${f(v)} %`); }
  return out;
}
