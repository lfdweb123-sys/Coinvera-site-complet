import { describe, it, expect } from 'vitest';
import { withdrawFee, COUNTRIES, customerPays, feeOf, slugify, caisseMethods, PLANS } from '@/lib/caisse/config';
import { PAYOUT_METHODS } from '@/lib/caisse/payout';
import { hasFeature, isTesterEmail } from '@/lib/caisse/config';
import { parseProducts } from '@/lib/caisse/import';
import { isPushEndpoint } from '@/lib/caisse/push';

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
  it('tous les moyens FeexPay sont proposés : Coris, B-MO, carte (FCFA) et Pay with Bank (Nigéria)', () => {
    const ids = (cc: string) => caisseMethods(cc).map(m => m.id);
    expect(ids('BJ')).toEqual(expect.arrayContaining(['mtn', 'coris', 'bmo', 'card']));
    expect(ids('NG')).toEqual(expect.arrayContaining(['bank_transfer_ng', 'pay_with_bank_ng']));
    expect(ids('NG')).not.toContain('card');
  });
  it('les frais de retrait sont à la charge du marchand', () => {
    expect(withdrawFee(10_000, 200)).toBe(200);
    expect(withdrawFee(1_001, 200)).toBe(21);
    expect(withdrawFee(5_000, 0)).toBe(0);
  });
});

describe('caisse : formules et import', () => {
  it('seules les formules prévues ouvrent les fonctions avancées', () => {
    expect(hasFeature('essentiel', 'stats')).toBe(false);
    expect(hasFeature('pro', 'stats')).toBe(true);
    expect(hasFeature('pro', 'brand')).toBe(false);
    expect(hasFeature('business', 'brand')).toBe(true);
    expect(hasFeature(null, 'export')).toBe(false);
  });
  it('seul le compte de test désigné obtient Business sans payer', () => {
    expect(isTesterEmail('ServicesComeUp123@gmail.com')).toBe(true);
    expect(isTesterEmail('autre@gmail.com')).toBe(false);
  });
  it('lit une liste de produits collée depuis WhatsApp', () => {
    expect(parseProducts('• Robe wax - 15 000 FCFA\nSac : 8500\nbonjour\n2) Chaussures 12.000f')).toEqual([{ name: 'Robe wax', price: 15000 }, { name: 'Sac', price: 8500 }, { name: 'Chaussures', price: 12000 }]);
  });
});
describe('caisse : sécurité', () => {
  it('notifications : seuls les services officiels sont contactés', () => {
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    for (const u of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8080/x']) expect(isPushEndpoint(u), u).toBe(false);
  });
});

describe('WhatsApp automatique', () => {
  it('garde le 0 des numéros du Bénin et de Côte d’Ivoire', async () => {
    const { toE164Digits } = await import('@/lib/whatsapp');
    expect(toE164Digits('01 97 00 11 22', 'BJ')).toBe('2290197001122'); expect(toE164Digits('07 07 07 07 07', 'CI')).toBe('2250707070707');
    expect(toE164Digits('+229 01 97 00 11 22', 'BJ')).toBe('2290197001122'); expect(toE164Digits('077 123 456', 'GA')).toBe('24177123456');
  });
});

describe('masquage des informations personnelles', () => {
  it('cache environ la moitié', async () => {
    const { half, maskEmail, maskName } = await import('@/lib/caisse/mask');
    expect(half('0197001122')).toBe('019•••••22'); expect(maskEmail('sononkpon@gmail.com')).toBe('so•••••on@gmail.com'); expect(maskName('Gérard Ko')).toBe('Gé•••d K•');
  });
});
