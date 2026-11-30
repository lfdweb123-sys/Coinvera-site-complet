import { describe, expect, it, vi } from 'vitest';
import { fillBalances } from '@/lib/cards/balances';
const card = (id: number, balance: any, status = 'active') => ({ id, status, balance, pending: null as any });
describe('soldes manquants de la liste des cartes standard', () => {
  it('relit uniquement les cartes sans solde et complète la liste', async () => {
    const cs = [card(1, '10.00'), card(2, null), card(3, '')], read = vi.fn(async (id: number) => ({ balance: String(id * 5), pending: '0.00' }));
    expect(await fillBalances(cs, read)).toBe(2); expect(read).toHaveBeenCalledTimes(2); expect(cs.map(c => c.balance)).toEqual(['10.00', '10', '15']); expect(cs[1].pending).toBe('0.00');
  });
  it('ne lit pas les cartes fermées, expirées ou en création ; plafonne le nombre de lectures', async () => {
    const read = vi.fn(async () => ({ balance: '1.00' })); const cs = [card(1, null, 'closed'), card(2, null, 'expired'), card(3, null, 'issuing'), ...Array.from({ length: 12 }, (_, i) => card(10 + i, null))];
    await fillBalances(cs, read, 8); expect(read).toHaveBeenCalledTimes(8);
  });
  it('une lecture en échec ou illisible laisse le solde à null sans faire échouer la liste', async () => {
    const cs = [card(1, null), card(2, null), card(3, null)], read = async (id: number) => { if (id === 1) throw new Error('503'); return { balance: id === 2 ? null : 'abc' }; };
    expect(await fillBalances(cs, read)).toBe(0); expect(cs.every(c => c.balance === null)).toBe(true);
  });
});
