import { describe, it, expect } from 'vitest';
import { coverage, CARD_PROPOSED } from '../lib/cards/pricing';
describe('couverture des frais CryptoInfra', () => {
  it('les tarifs proposés sont rentables sur des scénarios courants', () => {
    for (const sc of [{ load: 50, payments: 10, months: 3 }, { load: 100, payments: 20, months: 3 }, { load: 200, payments: 20, months: 6 }]) expect(coverage(CARD_PROPOSED, sc).net).toBeGreaterThan(0);
  });
  it('calcule le coût attendu', () => { expect(coverage({ issueFlat: 0, issueBps: 0, loadFlat: 0, loadBps: 0 }, { load: 100, payments: 10, months: 1 }).cost).toBeCloseTo(1.5 + 1.3 + 5, 5); });
});
