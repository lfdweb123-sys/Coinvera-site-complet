import { describe, expect, it } from 'vitest';
import { caisseCommissionEvent, ledgerCommissionEvent } from '@/lib/commissions';

describe('admin commissions', () => {
  it('uses signed platform revenue ledger entries and ignores unrelated ledger lines', () => {
    const event = ledgerCommissionEvent('entry-1', {
      type: 'esim_refund', merchantId: 'merchant-1', createdAt: new Date('2026-12-01T10:00:00Z'),
      lines: [
        { account: 'platform:revenue', dir: 'debit', amount: 125_000 },
        { account: 'merchant:merchant-1:available', dir: 'credit', amount: 125_000 },
      ],
    });
    expect(event).toMatchObject({ source: 'esim', kind: 'net', amount: -0.125, currency: 'USD', reference: 'entry-1' });
  });

  it('shows Caisse order surcharge as gross fees, not as net platform revenue', () => {
    const event = caisseCommissionEvent('pay-1', {
      status: 'paid', kind: 'order', paidAt: 1796128800000, amount: 1080, credit: 1000, cur: 'XOF', shopId: 'shop-1',
    });
    expect(event).toMatchObject({ source: 'caisse', kind: 'gross_fee', amount: 80, currency: 'XOF', merchantId: 'shop-1' });
  });

  it('excludes unpaid Caisse payments and separates gross subscription receipts', () => {
    expect(caisseCommissionEvent('pending', { status: 'awaiting', kind: 'order', paidAt: Date.now(), amount: 10, credit: 8 })).toBeNull();
    expect(caisseCommissionEvent('sub', {
      status: 'paid', kind: 'sub', paidAt: 1796128800000, amount: 6500, usd: 9, cur: 'XOF', shopId: 'shop-2',
    })).toMatchObject({ source: 'subscriptions', kind: 'gross_revenue', amount: 9, currency: 'USD' });
  });
});
