import { describe, it, expect } from 'vitest';
import { coverage, CARD_PROPOSED, CI_COSTS } from '../lib/cards/pricing';
describe('couverture des frais CryptoInfra', () => {
  it('les tarifs par défaut sont rentables, avec et sans KYC, sur des scénarios courants', () => {
    for (const sc of [{ load: 50, payments: 10, months: 3 }, { load: 100, payments: 20, months: 3 }, { load: 200, payments: 20, months: 6 }, { load: 100, payments: 30, months: 12, privacy: true }, { load: 100, payments: 30, months: 24, privacy: true }]) expect(coverage(CARD_PROPOSED, sc).net).toBeGreaterThan(0);
  });
  it('chaque frais refacturé couvre son coût CryptoInfra (part portefeuille)', () => {
    const p = CARD_PROPOSED; expect(p.monthlyFee).toBeGreaterThanOrEqual(CI_COSTS.monthlyWallet); expect(p.paymentFee).toBeGreaterThanOrEqual(CI_COSTS.paymentWallet); expect(p.declineFee).toBeGreaterThanOrEqual(CI_COSTS.paymentWallet);
    expect(p.threeDsFee).toBeGreaterThanOrEqual(CI_COSTS.paymentWallet); expect(p.annualFee).toBeGreaterThanOrEqual(CI_COSTS.annualPrivacy); expect(p.unblockFee).toBeGreaterThanOrEqual(CI_COSTS.unblock);
    expect(p.applePayBps).toBeGreaterThanOrEqual(CI_COSTS.applePayBps); expect(p.googlePayBps).toBeGreaterThanOrEqual(CI_COSTS.googlePayBps); expect(p.loadBps / 100).toBeGreaterThan(CI_COSTS.walletRechargePct);
  });
  it('calcule le coût attendu', () => { expect(coverage({ issueFlat: 0, issueBps: 0, loadFlat: 0, loadBps: 0, monthlyFee: 0, paymentFee: 0 }, { load: 100, payments: 10, months: 1 }).cost).toBeCloseTo(1.5 + 1 + 2.5, 5); });
});
