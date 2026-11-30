import { describe, expect, it } from 'vitest';
import { holderOf } from '@/lib/scarab/cards';
describe('nom affiché sur la carte', () => {
  it('ordre : titulaire réel > nom imprimé > titulaire vérifié > nom du compte de l’acheteur ; jamais vide si l’acheteur est connu', () => {
    expect(holderOf({ holderName: 'A B' }, { firstName: 'C', lastName: 'D' }, 'E F')).toBe('A B');
    expect(holderOf({ nameOnCard: 'N P' }, { firstName: 'C', lastName: 'D' }, 'E F')).toBe('N P');
    expect(holderOf({}, { firstName: 'C', lastName: 'D' }, 'E F')).toBe('C D');
    expect(holderOf({}, null, '  Kocou   Akouessi ')).toBe('Kocou   Akouessi');
    expect(holderOf({}, null, null)).toBeNull();
  });
});
