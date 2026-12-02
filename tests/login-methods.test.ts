import { describe, expect, it } from 'vitest';
import { disabledOf, isBlocked, keepsAccess } from '@/lib/login-methods';
describe('méthodes de connexion', () => {
  it('lit la liste en ignorant les valeurs inconnues', () => { expect(disabledOf({ disabledMethods: ['google.com', 'x', 3] })).toEqual(['google.com']); expect(disabledOf(null)).toEqual([]); expect(disabledOf({ disabledMethods: 'google.com' })).toEqual([]); });
  it('bloque seulement une méthode désactivée ; l’empreinte (custom) n’est jamais bloquée', () => {
    const p = { disabledMethods: ['google.com', 'password'] };
    expect(isBlocked(p, 'google.com')).toBe(true); expect(isBlocked(p, 'password')).toBe(true); expect(isBlocked(p, 'github.com')).toBe(false); expect(isBlocked(p, 'custom')).toBe(false); expect(isBlocked(p, undefined)).toBe(false);
  });
  it('garde toujours une entrée : méthode liée active ou empreinte', () => {
    expect(keepsAccess(['google.com', 'password'], ['google.com', 'password'], 0)).toBe(false);
    expect(keepsAccess(['google.com', 'password'], ['google.com'], 0)).toBe(true);
    expect(keepsAccess(['google.com'], ['google.com'], 1)).toBe(true);
    expect(keepsAccess([], [], 0)).toBe(false);
  });
});
