import { describe, expect, it } from 'vitest';
import { dropExchange, findMsg, nthFromEnd, type HMsg } from '@/lib/ai/history';
const L: HMsg[] = [{ r: 'u', t: 'bonjour' }, { r: 'a', t: 'salut …' }, { r: 'u', t: 'bonjour' }, { r: 'a', t: 'encore' }, { r: 'u', t: 'bonjour', x: true }];
describe('messages du chat', () => {
  it('retrouve le bon message parmi des doublons, sans compter les envois échoués', () => {
    expect(nthFromEnd(L, 0)).toBe(1); expect(findMsg(L, 'u', 'bonjour', 1)).toBe(0); expect(findMsg(L, 'u', 'bonjour', 0)).toBe(2);
  });
  it('ignore la marque de réponse interrompue et les espaces', () => { expect(findMsg(L, 'a', 'salut\n', 0)).toBe(1); expect(findMsg(L, 'u', 'absent', 0)).toBe(-1); });
  it('supprime la question avec sa réponse', () => { expect(dropExchange(L, 2).map(m => m.t)).toEqual(['bonjour', 'salut …', 'bonjour']); expect(dropExchange(L, 4)).toHaveLength(4); });
});
