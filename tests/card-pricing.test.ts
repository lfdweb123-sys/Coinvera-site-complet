import { describe, it, expect } from 'vitest';
import { CARD_PROPOSED, gain, usageLines, usagePrice } from '../lib/cards/pricing';
describe('tarifs des cartes', () => {
  it('chaque frais d’usage est refacturé au-dessus de son coût, avec au moins 1 % de gain', () => {
    expect(usagePrice(250_000, 2000)).toBe(300_000); expect(usagePrice(250_000, 0)).toBe(252_500); expect(usagePrice(1, 2000)).toBe(2);
  });
  it('les tarifs par défaut dégagent un gain sur l’émission, la recharge et l’usage', () => {
    const g = gain(CARD_PROPOSED, { opening: 20, reloads: 2, reload: 100, usageFees: 10 });
    expect(g.issue).toBeCloseTo(2.5); expect(g.load).toBeCloseTo(7); expect(g.usage).toBeCloseTo(2); expect(g.total).toBeCloseTo(11.5);
  });
  it('affiche le tarif total : part de la carte + notre part avec la marge', () => {
    const p = { card_fee_total: { per_transaction: '0.50', monthly_service: '0.60', atm_flat: '4', atm_pct: '4', wallet_pay_pct: { apple_pay: '0.7' } }, card_use_fee: { per_transaction: '0.25', monthly_service: '0.30', atm_flat: '2', atm_pct: '2', wallet_pay_pct: { apple_pay: '0.35' } } };
    expect(usageLines(p, 2000)).toEqual(['Par paiement : 0,55 $', 'Par mois, seulement si la carte a été rechargée ou utilisée : 0,66 $', 'Retrait au distributeur : 4,40 $ + 4,40 %', 'Apple Pay : 0,77 %']);
    expect(usageLines(undefined, 2000)).toEqual([]);
  });
});
