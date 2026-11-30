import { describe, expect, it } from 'vitest';
import { hue } from '@/components/ProCards';
describe('couleur d’avatar des cartes', () => {
  it('accepte un identifiant numérique (carte standard), texte, vide ou absent sans planter', () => {
    for (const id of [12345, '01M8A2QJ1X22YTCWDVJNEY4938', '', undefined, null, 0]) expect(typeof hue(id)).toBe('string');
    expect(hue(12345)).toBe(hue('12345'));
  });
});
