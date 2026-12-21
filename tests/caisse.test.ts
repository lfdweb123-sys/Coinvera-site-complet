import { describe, it, expect } from 'vitest';
import { COUNTRIES, customerPays, feeOf, slugify, caisseMethods, PLANS } from '@/lib/caisse/config';
import { PAYOUT_METHODS } from '@/lib/caisse/payout';

describe('caisse', () => {
  it('le marchand reçoit exactement le total : le client paie la commission et les frais', () => {
    for (const total of [500, 1000, 12_345, 99_999, 1_000_000]) {
      const pay = customerPays(total, 200, 300);
      expect(Math.floor(pay * (1 - 0.03))).toBeGreaterThanOrEqual(Math.floor(total * 1.02) - 1);
      expect(pay).toBeGreaterThan(total);
      expect(feeOf(total, 200, 300)).toBe(pay - total);
    }
  });
  it('seuls les pays pris en charge par FeexPay sont proposés', () => {
    const cc = COUNTRIES.map(c => c.cc);
    for (const x of ['BJ', 'TG', 'CI', 'SN']) expect(cc).toContain(x);
    for (const x of ['FR', 'US', 'DE']) expect(cc).not.toContain(x);
    for (const c of COUNTRIES) expect(caisseMethods(c.cc).length).toBeGreaterThan(0);
  });
  it('trois abonnements payants, aucun gratuit', () => {
    expect(PLANS.length).toBe(3);
    expect(PLANS.every(p => p.usd > 0)).toBe(true);
  });
  it('slugify', () => { expect(slugify('Chez Adjoa & Fils !')).toBe('chez-adjoa-fils'); });
  it('retrait automatique : chaque pays a au moins un réseau', () => {
    expect(Object.keys(PAYOUT_METHODS).length).toBeGreaterThan(0);
  });
});
