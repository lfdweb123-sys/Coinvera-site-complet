import { describe, expect, it } from 'vitest';
import { CONSENT_SCRIPT, CONSENT_TTL, consentValue, readConsent } from '@/lib/consent';
describe('consentement aux cookies', () => {
  const now = 1_800_000_000_000;
  it('un choix valide est relu, accord comme refus', () => { expect(readConsent(consentValue(true, now - 1000), now)).toMatchObject({ a: true }); expect(readConsent(consentValue(false, now - 1000), now)).toMatchObject({ a: false }); });
  it('aucun choix, valeur illisible ou invalide : pas de consentement', () => { for (const v of [null, '', 'oui', '{}', '{"v":2,"a":true,"at":1}', '{"v":1,"a":"true","at":1}']) expect(readConsent(v, now)).toBeNull(); });
  it('le choix expire après 6 mois et une date future est refusée', () => { expect(readConsent(consentValue(true, now - CONSENT_TTL - 1), now)).toBeNull(); expect(readConsent(consentValue(true, now + 3_600_000), now)).toBeNull(); });
  it('le script d’en-tête refuse tout par défaut avant les balises', () => { expect(CONSENT_SCRIPT).toContain("g('consent','default'"); expect(CONSENT_SCRIPT).toContain("var s=a?'granted':'denied'"); expect(CONSENT_SCRIPT).toContain("analytics_storage:s"); });
});
