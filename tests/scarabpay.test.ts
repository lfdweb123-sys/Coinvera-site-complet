import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Encaissement ScarabPay : client, signature des webhooks, aiguillage des prestataires, et route webhook (double contrôle, idempotence, cas d'échec).
const { store, settle, alerts, notifs } = vi.hoisted(() => ({ store: {} as Record<string, any>, settle: vi.fn(async (_id: string, _ch: any) => {}), alerts: [] as string[], notifs: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ get: async () => ({ exists: p in store, data: () => store[p] }), update: async (o: any) => { Object.assign(store[p], o); }, create: async () => {}, delete: async () => {} }) } }));
vi.mock('@/lib/settle', () => ({ settlePayment: settle }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (s: string) => { alerts.push(s); } }));
vi.mock('@/lib/webhooks', () => ({ notifyMerchant: async (_m: string, e: string) => { notifs.push('hook:' + e); } }));
vi.mock('@/lib/audit', () => ({ notify: async (_m: string, t: string) => { notifs.push('notify:' + t); } }));
vi.mock('@/lib/receipt-events', () => ({ receiptPayment: async () => { notifs.push('receipt'); } }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/processor', () => ({ createCharge: async () => ({ id: '999', checkout_url: 'https://proc/pay' }), getCharge: async () => ({ status: 'paid', amount: 5, fee: 0.1 }) }));
vi.mock('@/lib/scarab/webhook', async () => { const c = await import('@/lib/scarabpay/client'); return { handleEvent: async () => { notifs.push('card'); }, verifyWebhook: (raw: string, h: string, s: string) => c.verifyWebhookSignature(raw, h, s) }; });
import { POST } from '@/app/api/webhooks/scarab/route';
import { createCollection, providerOf, readCollection, settleCollection, wantedProvider } from '@/lib/collect';
import { createInvoice, verifyWebhookSignature, ScarabPayError } from '@/lib/scarabpay/client';

const SECRET = 's3cret-webhook-secret';
const sign = (raw: string, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const INV = (o: any = {}) => ({ id: 'inv_8f2k1m0q7x3c9v5b4n6z', order_id: 'tx1', status: 'paid', amount: '20.00', currency: 'USD', paid_amount: '20.00', checkout_url: 'https://scarabpay.com/pay/i/inv_8f2k1m0q7x3c9v5b4n6z', sandbox: false, ...o });
let handler: (method: string, path: string, body: any, auth: string) => [number, any]; const calls: { method: string; path: string; body: any; auth: string }[] = [];
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; calls.length = 0; alerts.length = 0; notifs.length = 0; settle.mockClear(); settle.mockImplementation(async () => {});
  process.env.SCARABPAY_API_KEY = 'sk_live_' + 'a'.repeat(30); process.env.SCARABPAY_TEST_API_KEY = 'sk_test_' + 'b'.repeat(30); process.env.SCARABPAY_WEBHOOK_SECRET = SECRET; delete process.env.COLLECTION_PROVIDER;
  vi.stubGlobal('fetch', async (u: URL, init: any) => { const url = new URL(String(u)); const c = { method: init.method, path: url.pathname.replace('/pay/api/v1', '') + url.search, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.Authorization }; calls.push(c); const [s, j] = handler(c.method, c.path, c.body, c.auth); return new Response(JSON.stringify(j), { status: s }); });
  handler = () => [404, { error: { code: 'not_found' } }];
});
const tx = (o: any = {}) => { store['transactions/tx1'] = { merchantId: 'm1', amount: 20e6, mode: 'live', status: 'pending', processorChargeId: 'inv_8f2k1m0q7x3c9v5b4n6z', orderRef: 'o1', ...o }; };
const hook = (event: string, data: any = INV(), o: any = {}, sig?: string) => { const raw = JSON.stringify({ id: 'evt_1', event, sandbox: false, data, ...o }); return POST(new Request('https://x/api/webhooks/scarab', { method: 'POST', body: raw, headers: { 'x-scarabpay-signature': sig ?? sign(raw), 'x-scarabpay-event': event } })); };
const paidApi = () => { handler = (m, p) => p.startsWith('/invoices/') ? [200, { data: INV() }] : p.startsWith('/payments') ? [200, { data: [{ id: 'pay_1', invoice_id: 'inv_8f2k1m0q7x3c9v5b4n6z', status: 'credited', fee: '0.10', net: '19.90' }], meta: { page: 1, pages: 1, total: 1 } }] : [404, {}]; };

describe('signature des webhooks', () => {
  const raw = '{"event":"invoice.paid"}';
  it('accepte une signature valide', () => expect(verifyWebhookSignature(raw, sign(raw), SECRET)).toBe(true));
  it('refuse mauvais secret, corps modifié, en-tête absent ou malformé', () => {
    expect(verifyWebhookSignature(raw, sign(raw, undefined, 'autre'), SECRET)).toBe(false); expect(verifyWebhookSignature(raw + ' ', sign(raw), SECRET)).toBe(false);
    expect(verifyWebhookSignature(raw, null, SECRET)).toBe(false); expect(verifyWebhookSignature(raw, 't=1,v1=zz', SECRET)).toBe(false); expect(verifyWebhookSignature(raw, 'v1=' + 'a'.repeat(64), SECRET)).toBe(false); expect(verifyWebhookSignature(raw, sign(raw), '')).toBe(false);
  });
  it('refuse un horodatage de plus de 5 minutes (rejeu), accepte 4 minutes', () => {
    const now = Date.now(); expect(verifyWebhookSignature(raw, sign(raw, Math.floor(now / 1000) - 301), SECRET, now)).toBe(false); expect(verifyWebhookSignature(raw, sign(raw, Math.floor(now / 1000) - 240), SECRET, now)).toBe(true);
  });
});
describe('client', () => {
  it('envoie la clé en Bearer et le montant en chaîne ; une clé de test ne sert jamais en live', async () => {
    handler = () => [201, { data: INV({ status: 'pending' }) }]; await createInvoice('live', { amount: '20.00', order_id: 'tx1' });
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/invoices', auth: 'Bearer ' + process.env.SCARABPAY_API_KEY, body: { amount: '20.00', order_id: 'tx1' } });
    process.env.SCARABPAY_API_KEY = 'sk_test_' + 'c'.repeat(30); await expect(createInvoice('live', { amount: '1.00', order_id: 'a' })).rejects.toMatchObject({ code: 'scarabpay_key_mode_mismatch' }); expect(calls.length).toBe(1);
  });
  it('remonte le code d’erreur stable et les champs invalides', async () => {
    handler = () => [422, { error: { code: 'validation_failed', fields: { order_id: ['required'] } } }]; await expect(createInvoice('live', { amount: '20.00', order_id: '' })).rejects.toMatchObject({ code: 'validation_failed', status: 422, fields: { order_id: ['required'] } });
  });
  it('sans clé : refus avant tout appel', async () => { delete process.env.SCARABPAY_API_KEY; await expect(createInvoice('live', { amount: '1.00', order_id: 'a' })).rejects.toBeInstanceOf(ScarabPayError); expect(calls.length).toBe(0); });
});
describe('aiguillage des prestataires', () => {
  it('ScarabPay actif dès que la clé est là ; COLLECTION_PROVIDER=processor force l’ancien ; sans clé, ancien prestataire', async () => {
    expect(wantedProvider()).toBe('scarabpay'); process.env.COLLECTION_PROVIDER = 'processor'; expect(wantedProvider()).toBe('processor');
    expect(await createCollection('live', { txId: 't', amount: 5, title: 'x' })).toEqual({ id: '999', checkoutUrl: 'https://proc/pay' }); expect(calls.length).toBe(0);
    delete process.env.COLLECTION_PROVIDER; delete process.env.SCARABPAY_API_KEY; delete process.env.SCARABPAY_TEST_API_KEY; expect(wantedProvider()).toBe('processor');
  });
  it('crée une facture avec order_id = transaction et montant à 2 décimales', async () => {
    process.env.COLLECTION_PROVIDER = 'scarabpay'; handler = () => [201, { data: INV({ status: 'pending' }) }];
    expect(await createCollection('live', { txId: 'tx1', amount: 20, title: 'Plan Gold', customerEmail: 'a@b.co' })).toEqual({ id: 'inv_8f2k1m0q7x3c9v5b4n6z', checkoutUrl: 'https://scarabpay.com/pay/i/inv_8f2k1m0q7x3c9v5b4n6z' });
    expect(calls[0].body).toMatchObject({ amount: '20.00', order_id: 'tx1', customer_ref: 'tx1', description: 'Plan Gold', customer_email: 'a@b.co' });
  });
  it('refuse un montant qui n’est pas au centime près (le crédit ne correspondrait pas)', async () => {
    process.env.COLLECTION_PROVIDER = 'scarabpay'; await expect(createCollection('live', { txId: 't', amount: 12.345, title: 'x' })).rejects.toMatchObject({ code: 'invalid_amount' }); expect(calls.length).toBe(0);
  });
  it('rejoue une fois la création sur 502 avec le MÊME order_id', async () => {
    process.env.COLLECTION_PROVIDER = 'scarabpay'; let n = 0; handler = () => (++n === 1 ? [502, { error: { code: 'provider_error' } }] : [201, { data: INV({ status: 'pending' }) }]);
    await createCollection('live', { txId: 'tx1', amount: 20, title: 'x' }); expect(calls.map(c => c.body.order_id)).toEqual(['tx1', 'tx1']);
  });
  it('lit chaque paiement chez SON prestataire, d’après l’identifiant', async () => {
    expect(providerOf('inv_abc')).toBe('scarabpay'); expect(providerOf('4551234')).toBe('processor');   // la variable n'affecte pas un paiement existant
    expect(await readCollection('live', '4551234', 'tx9')).toEqual({ status: 'paid', amount: 5, fee: 0.1 }); expect(calls.length).toBe(0);
  });
  it('facture payée : montant de la facture et frais exacts du paiement on-chain', async () => { paidApi(); expect(await readCollection('live', 'inv_8f2k1m0q7x3c9v5b4n6z', 'tx1')).toEqual({ status: 'paid', amount: 20, fee: 0.1 }); });
  it('frais inconnus : repli sur le taux du projet, arrondi au-dessus', async () => {
    handler = (_m, p) => p.startsWith('/invoices/') ? [200, { data: INV() }] : p.startsWith('/payments') ? [500, {}] : p === '/me' ? [200, { data: { fee_percent: 0.5 } }] : [404, {}];
    expect(await readCollection('live', 'inv_8f2k1m0q7x3c9v5b4n6z', 'tx1')).toEqual({ status: 'paid', amount: 20, fee: 0.1 });
  });
  it('refuse une facture dont order_id n’est pas notre transaction', async () => { paidApi(); await expect(readCollection('live', 'inv_8f2k1m0q7x3c9v5b4n6z', 'autre')).rejects.toMatchObject({ code: 'order_mismatch' }); });
});
describe('route webhook', () => {
  it('invoice.paid : crédite UNE fois avec les chiffres relus chez ScarabPay, puis notifie', async () => {
    tx(); paidApi(); const r = await hook('invoice.paid'); expect(r.status).toBe(200);
    expect(settle).toHaveBeenCalledTimes(1); expect(settle).toHaveBeenCalledWith('tx1', { status: 'paid', amount: 20, fee: 0.1 }); expect(notifs).toEqual(['notify:Paiement confirmé', 'hook:payment.confirmed', 'receipt']);
  });
  it('signature invalide : 400, aucun appel ni crédit', async () => { tx(); paidApi(); expect((await hook('invoice.paid', INV(), {}, sign('x'))).status).toBe(401); expect(settle).not.toHaveBeenCalled(); expect(calls.length).toBe(0); });
  it('sans secret configuré : 503', async () => { delete process.env.SCARABPAY_WEBHOOK_SECRET; expect((await hook('invoice.paid')).status).toBe(503); });
  it('le webhook seul ne suffit pas : facture non payée chez ScarabPay = rien n’est crédité', async () => {
    tx(); handler = (_m, p) => p.startsWith('/invoices/') ? [200, { data: INV({ status: 'pending' }) }] : [404, {}]; expect((await hook('invoice.paid')).status).toBe(200); expect(settle).not.toHaveBeenCalled();
  });
  it('facture inconnue, ou portée par une autre transaction : ignorée', async () => {
    paidApi(); expect((await hook('invoice.paid')).status).toBe(200); tx({ processorChargeId: 'inv_other' }); expect((await hook('invoice.paid')).status).toBe(200); expect(settle).not.toHaveBeenCalled();
  });
  it('événement sandbox sur une transaction live (ou l’inverse) : ignoré', async () => { tx(); paidApi(); await hook('invoice.paid', INV(), { sandbox: true }); expect(settle).not.toHaveBeenCalled(); });
  it('ScarabPay injoignable : 500 pour qu’il réessaie ; incohérence de montant : alerte et 200', async () => {
    tx(); handler = () => [503, {}]; expect((await hook('invoice.paid')).status).toBe(500); expect(settle).not.toHaveBeenCalled();
    paidApi(); settle.mockRejectedValueOnce(new Error('amount_mismatch')); expect((await hook('invoice.paid')).status).toBe(200); expect(alerts).toEqual(['Paiement ScarabPay non crédité']);
  });
  it('doublon : un second webhook sur une transaction déjà confirmée ne renotifie pas', async () => { tx({ status: 'confirmed' }); paidApi(); await hook('invoice.paid'); expect(notifs).toEqual(['receipt']); });
  const past = () => new Date(Date.now() - 3600_000).toISOString(), future = () => new Date(Date.now() + 600_000).toISOString();
  const lateApi = (inv: any) => { handler = (_m, p) => p.startsWith('/invoices/') ? [200, { data: INV(inv) }] : p.startsWith('/payments') ? [200, { data: [{ id: 'p', invoice_id: 'inv_8f2k1m0q7x3c9v5b4n6z', status: 'credited', fee: '0.05', net: '9.95' }], meta: { page: 1, pages: 1, total: 1 } }] : [404, {}]; };
  it('paiement tardif mais complet : crédité automatiquement, sans action humaine', async () => {
    tx(); lateApi({ status: 'late', paid_amount: '20.00', expires_at: past() }); expect((await hook('invoice.late', INV({ status: 'late' }))).status).toBe(200);
    expect(settle).toHaveBeenCalledWith('tx1', expect.objectContaining({ amount: 20, fee: 0.05 })); expect(alerts).toEqual([]);
  });
  it('paiement incomplet : attendu tant que la facture est ouverte, crédité du montant REÇU une fois expirée (jamais plus)', async () => {
    tx(); lateApi({ status: 'underpaid', paid_amount: '10.00', expires_at: future() }); await hook('invoice.underpaid', INV({ status: 'underpaid' })); expect(settle).not.toHaveBeenCalled(); expect(store['transactions/tx1'].amount).toBe(20e6);
    lateApi({ status: 'underpaid', paid_amount: '10.00', expires_at: past() }); await hook('invoice.expired', INV({ status: 'underpaid' }));
    expect(store['transactions/tx1']).toMatchObject({ amount: 10e6, expectedAmount: 20e6, partial: true }); expect(settle).toHaveBeenCalledWith('tx1', expect.objectContaining({ amount: 10, expected: 20 })); expect(notifs).toContain('hook:payment.confirmed'); expect(alerts).toEqual([]);
  });
  it('settleCollection ne relève jamais le montant d’une transaction', async () => { tx(); await settleCollection('tx1', { status: 'paid', amount: 30, fee: 0, expected: 40 }); expect(store['transactions/tx1'].amount).toBe(20e6); });
  it('même webhook que les cartes : les événements de carte vont toujours au traitement des cartes', async () => {
    const raw = JSON.stringify({ type: 'card.created', data: {} }); const r = await POST(new Request('https://x', { method: 'POST', body: raw, headers: { 'x-scarabpay-signature': sign(raw), 'x-scarabpay-delivery': 'd1' } })); expect(r.status).toBe(200); expect(notifs).toEqual(['card']);
  });
  it('secret propre au projet d’encaissement accepté en plus du secret des cartes', async () => {
    process.env.SCARABPAY_PAY_WEBHOOK_SECRET = 'autre'; tx(); paidApi(); const raw = JSON.stringify({ event: 'invoice.paid', sandbox: false, data: INV() }); const t = Math.floor(Date.now() / 1000);
    const r = await POST(new Request('https://x', { method: 'POST', body: raw, headers: { 'x-scarabpay-signature': sign(raw, t, 'autre') } })); delete process.env.SCARABPAY_PAY_WEBHOOK_SECRET; expect(r.status).toBe(200); expect(settle).toHaveBeenCalledTimes(1);
  });
  it('ping et événements sans objet : 200 sans rien faire', async () => { expect((await hook('ping', {})).status).toBe(200); expect((await hook('deposit.received', { id: 'x' })).status).toBe(200); expect(calls.length).toBe(0); });
});
