import { describe, it, expect } from 'vitest';
import { purgeBlock } from '@/lib/records';
const NOW = Date.parse('2026-12-10T12:00:00Z'), DAY = 864e5;
describe('suppression des lignes en attente / remboursées après une journée', () => {
  it('refuse une ligne de moins d’un jour, même remboursée', () => { expect(purgeBlock('card_orders', { status: 'failed', createdAtMs: NOW - DAY / 2 }, NOW)).toBe('too_recent'); });
  it('refuse une date inconnue (prudence)', () => { expect(purgeBlock('proxnum_orders', { refunded: true }, NOW)).toBe('too_recent'); });
  it('accepte une commande remboursée de plus d’un jour', () => {
    expect(purgeBlock('proxnum_orders', { refunded: true, status: 'confirmed', createdAtMs: NOW - 2 * DAY }, NOW)).toBeNull();
    expect(purgeBlock('smspva_orders', { status: 'failed', requestedAt: NOW - 2 * DAY }, NOW)).toBeNull();
  });
  it('ne supprime jamais une commande qui porte de l’argent en cours', () => {
    for (const status of ['reserved', 'review', 'processing', 'waiting', 'confirmed']) expect(purgeBlock('card_orders', { status, createdAtMs: NOW - 5 * DAY }, NOW)).toBe('order_in_progress');
  });
  it('retrait : seul un retrait échoué est supprimable, jamais un retrait en attente', () => {
    expect(purgeBlock('withdrawals', { status: 'failed', createdAt: new Date(NOW - 3 * DAY).toISOString() }, NOW)).toBeNull();
    for (const status of ['pending', 'processing', 'completed']) expect(purgeBlock('withdrawals', { status, createdAtMs: NOW - 3 * DAY }, NOW)).toBe('withdrawal_in_progress');
  });
  it('lien de paiement : seulement s’il n’a jamais été utilisé', () => {
    expect(purgeBlock('payment_links', { uses: 0, createdAt: { _seconds: (NOW - 2 * DAY) / 1000 } }, NOW)).toBeNull();
    expect(purgeBlock('payment_links', { uses: 3, createdAtMs: NOW - 2 * DAY }, NOW)).toBe('transaction_successful');
  });
  it('collection inconnue : refusée', () => { expect(purgeBlock('merchants', { createdAtMs: NOW - 9 * DAY }, NOW)).toBe('not_allowed'); });
});
