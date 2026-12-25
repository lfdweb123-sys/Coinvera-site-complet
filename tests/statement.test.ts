import { describe, expect, it } from 'vitest';
import { buildStatement, fmtNum, statementExpiry, statementHolder, statementMerchant, summarize, type StatementTx } from '@/lib/statement';
const tx = (i: number, o: Partial<StatementTx> = {}): StatementTx => ({ id: `01HZX${String(i).padStart(21, '0')}`, at: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T15:28:00Z`, type: 'Paiement', merchant: `Boutique ${i} ✓ « spéciale »`, status: 'completed', amount: 1.5 + i, direction: 'out', ...o });
const base = { kind: 'Virtuals cards pro' as const, reference: 'REL-ABC123-202611291900', generatedAt: new Date('2026-11-29T18:00:00Z'), holder: 'KOCOU SIMPLICE AKOUESSI', email: 'a@b.co',
  card: { id: '01M8A2QJ1X22YTCWDVJNEY4938', product: 'Virtuals cards pro', last4: '9538', expiry: '11/29', status: 'active', issuedAt: '2026-11-25T10:00:00Z', balance: 4, currency: 'USD', billing: '3401 N. Miami Ave. Ste 230\nMiami, Florida 33127\nUnited States', topupMonth: 5, spentMonth: 1 } };
describe('relevé PDF', () => {
  it('formate les montants à la française', () => { expect(fmtNum(1234567.5)).toBe('1 234 567,50'); expect(fmtNum(-3)).toBe('-3,00'); });
  it('remplit les informations absentes sans inventer de données', () => {
    expect(statementHolder('')).toBe('Titulaire du compte Coinvera');
    expect(statementExpiry(null)).toBe('Non communiquée');
    expect(statementMerchant({ type: 'Rechargement', merchant: null })).toBe('Solde Coinvera');
    expect(statementMerchant({ type: 'Émission de la carte', merchant: '' })).toBe('Frais d’émission de la carte');
    expect(statementMerchant({ type: 'Paiement', merchant: null })).toBe('Détail non communiqué');
  });
  it('ne compte que les opérations terminées dans les totaux', () => {
    const s = summarize([tx(1, { amount: 10, direction: 'in' }), tx(2, { amount: 4 }), tx(3, { status: 'declined', amount: 9 }), tx(4, { status: 'pending', amount: 7 })]);
    expect(s).toEqual({ count: 4, inn: 10, out: 4, declined: 1, pending: 1 });
  });
  it('produit un PDF valide, paginé, même avec des caractères hors WinAnsi', async () => {
    const b = await buildStatement({ ...base, txs: Array.from({ length: 80 }, (_, i) => tx(i, i % 7 === 0 ? { status: 'declined', reason: 'insufficient_funds', channel: 'online' } : {})) });
    expect(Buffer.from(b.slice(0, 5)).toString()).toBe('%PDF-'); expect(b.length).toBeGreaterThan(5000);
  });
  it('accepte une carte sans opération', async () => { const b = await buildStatement({ ...base, txs: [] }); expect(b.length).toBeGreaterThan(1000); });
});
