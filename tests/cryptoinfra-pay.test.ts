import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { readGatewayPayment, verifyGatewaySignature } from '@/lib/cryptoinfra-pay';
import { methodsFor, methodProvider, providerOf } from '@/lib/collect';
const base = { payer_amount: '10.001', paid_amount: '10.001', credited_amount: '9.950995' };
describe('second guichet crypto', () => {
  const env = { ...process.env }; afterEach(() => { process.env = { ...env }; });
  it('est un troisième moyen, réservé à la production', () => {
    process.env.CRYPTOINFRA_API_KEY = 'ck_live_x'; process.env.SCARABPAY_API_KEY = 'k'; process.env.PROCESSOR_BASE_URL = 'https://p'; process.env.PROCESSOR_API_KEY = 'a'; process.env.PROCESSOR_TEST_API_KEY = 't'; delete process.env.COLLECTION_PROVIDER;
    expect(methodsFor('live', 10)).toEqual(['card', 'crypto', 'crypto2']); expect(methodsFor('test', 10)).toEqual(['card']);
    expect(methodProvider('crypto2')).toBe('cryptoinfra'); expect(providerOf('ci_pay_1')).toBe('cryptoinfra'); expect(providerOf('inv_1')).toBe('scarabpay');
  });
  it('payé : montant de la commande, frais réels', () => { expect(readGatewayPayment({ ...base, status: 'paid' }, 10)).toEqual({ status: 'paid', amount: 10, fee: 0.05 }); });
  it('jamais plus que le prix, même trop payé', () => { expect(readGatewayPayment({ ...base, status: 'overpaid', paid_amount: '20', credited_amount: '19.9' }, 10).amount).toBe(10); });
  it('incomplet clôturé : seulement la part reçue', () => { expect(readGatewayPayment({ status: 'underpaid', payer_amount: '10', paid_amount: '4', credited_amount: '3.98' }, 10)).toEqual({ status: 'paid', amount: 4, fee: 0.02, expected: 10 }); });
  it('rien sur notre solde, ou en attente : aucun crédit', () => {
    expect(readGatewayPayment({ ...base, status: 'paid', credited_amount: '0' }, 10).status).toBe('pending'); expect(readGatewayPayment({ ...base, status: 'confirming' }, 10).status).toBe('confirming'); expect(readGatewayPayment({ status: 'expired' }, 10).status).toBe('expired');
  });
  it('vérifie la signature', () => { const raw = '{"order_id":"a"}', sig = crypto.createHmac('sha256', 's').update(raw).digest('hex'); expect(verifyGatewaySignature(raw, sig, 's')).toBe(true); expect(verifyGatewaySignature(raw + ' ', sig, 's')).toBe(false); expect(verifyGatewaySignature(raw, sig, '')).toBe(false); });
});
