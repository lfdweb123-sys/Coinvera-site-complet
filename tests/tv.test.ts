import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
// TV et cartes cadeaux : prix, débit unique, refus, issue incertaine, codes réservés à l'acheteur. Aucun appel réel : `fetch` est simulé.
const { store, bal, mails, alerts } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, mails: [] as string[], alerts: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; } });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]), limit: () => query(name, f),
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => ({ ...store[p] }) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []), runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: () => {} }));
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'enc:' + Buffer.from(s).toString('base64'), dec: (s: string) => Buffer.from(s.slice(4), 'base64').toString() }));
vi.mock('@/lib/audit', () => ({ notify: async (_u: string, t: string, b: string) => { mails.push(t + ' ' + b); } }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (s: string) => { alerts.push(s); } }));

import { adminAction, buy, codes, sweepTv } from '@/lib/tv/orders';
import { price, operators } from '@/lib/tv/catalog';
import { _resetTokens } from '@/lib/tv/providers';
import { _resetFx } from '@/lib/tv/fx';
import { tvConfig } from '@/lib/tv/config';

const e = (s: string) => 'enc:' + Buffer.from(s).toString('base64');
const world = { order: { status: 200, body: { transactionId: 77, status: 'SUCCESSFUL' } as any }, cards: [{ cardNumber: 'N-1', pinCode: 'SECRET-PIN' }] as any[], report: 'SUCCESSFUL', throwOrder: false, ngn: [1500, 1500], calls: [] as { url: string; init: any }[] };
const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status });
const product = { productId: 5, productName: 'Netflix BJ', denominationType: 'FIXED', recipientCurrencyCode: 'XOF', senderCurrencyCode: 'USD', senderFee: 0.5, fixedRecipientDenominations: [5000], fixedRecipientToSenderDenominationsMap: { '5000.0': 10 }, country: { isoName: 'BJ' } };
vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
  world.calls.push({ url, init });
  if (url.startsWith('https://open.er-api')) return json({ rates: { NGN: world.ngn[0], USD: 1 } });
  if (url.startsWith('https://api.exchangerate-api')) return json({ rates: { NGN: world.ngn[1], USD: 1 } });
  if (url.includes('/oauth/token')) return json({ access_token: 'tok', expires_in: 3600 });
  if (url.endsWith('/products/5')) return json(product);
  if (url.endsWith('/orders')) { if (world.throwOrder) throw new Error('timeout'); return json(world.order.body, world.order.status); }
  if (url.endsWith('/cards')) return json(world.cards);
  if (url.includes('/reports/transactions?')) return json({ content: [{ transactionId: 77, status: world.report, customIdentifier: decodeURIComponent(url.split('customIdentifier=')[1]) }] });
  if (url.includes('/billers?')) return json({ content: [{ id: 9, name: 'Canal+', type: 'TV_BILL_PAYMENT', countryCode: 'BJ', localAmountSupported: true, localTransactionCurrencyCode: 'XOF', minLocalTransactionAmount: 1000 }] });
  if (url.endsWith('/tv/packages/DSTV')) return json({ data: [{ code: 'padi', name: 'Padi', amount: '3000' }] });
  if (url.endsWith('/tv/validate')) return json({ success: true, data: { Customer_Name: 'Ada' } });
  if (url.endsWith('/tv/pay')) return json({ success: true, data: { orderNo: 'O1', status: 'Pending' } });
  return json({ message: 'not found' }, 404);
}));
const me = { uid: 'u1', email: 'a@b.co' };
const gift = (over: any = {}) => ({ source: 'g' as const, id: '5', country: 'BJ', amount: 5000, requestId: 'req-00000001', maxUnits: 20_000_000, countryConfirmed: true, ...over });
const COST = 10_500_000, PRICE = 11_025_000;   // 10 $ + 0,50 $ de frais, marge 5 %
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; mails.length = 0; alerts.length = 0; _resetTokens(); _resetFx();
  Object.assign(world, { order: { status: 200, body: { transactionId: 77, status: 'SUCCESSFUL' } }, cards: [{ cardNumber: 'N-1', pinCode: 'SECRET-PIN' }], report: 'SUCCESSFUL', throwOrder: false, ngn: [1500, 1500], calls: [] });
  bal.available = 50_000_000;
  store['tv_settings/config'] = { reloadlyOn: true, reloadlyId: 'id', reloadlySecretEnc: e('s'), budpayOn: true, budpaySecretEnc: e('sk'), budpayPublic: 'pk', marginBps: 500, minMarginUsd: 0.2, off: [] };
});
const order = () => store['tv_orders/u1_req-00000001'];
describe('TV et cartes cadeaux', () => {
  it('calcule le prix côté serveur : coût, frais et marge', async () => {
    expect(await price(await tvConfig(), gift())).toMatchObject({ baseUnits: 10_000_000, providerFeeUnits: 500_000, costUnits: COST, priceUnits: PRICE, netflix: true });
    await expect(price(await tvConfig(), gift({ amount: 7000 }))).rejects.toMatchObject({ code: 'tv_amount_invalid' });
  });
  it('débite une seule fois, livre le code chiffré et ne le met dans aucune notification', async () => {
    const a = await buy(me, gift()), b = await buy(me, gift());
    expect([a.status, b.status]).toEqual(['successful', 'successful']); expect(world.calls.filter(c => c.url.endsWith('/orders'))).toHaveLength(1);
    expect(bal).toMatchObject({ available: 50_000_000 - PRICE, tv_reserved: 0, tv_spent: PRICE });
    expect(order().codesEnc).not.toContain('SECRET-PIN'); expect(JSON.stringify(a)).not.toContain('SECRET-PIN'); expect(mails.join()).not.toContain('SECRET-PIN');
    expect(await codes('u1', a.id)).toEqual([{ number: 'N-1', pin: 'SECRET-PIN' }]);
    await expect(codes('autre', a.id)).rejects.toMatchObject({ status: 404 });
  });
  it('exige la confirmation du pays et refuse un prix qui a monté, sans débit', async () => {
    await expect(buy(me, gift({ countryConfirmed: false }))).rejects.toMatchObject({ code: 'tv_country_confirm' });
    await expect(buy(me, gift({ maxUnits: PRICE - 1 }))).rejects.toMatchObject({ code: 'price_changed' });
    expect(bal.available).toBe(50_000_000);
  });
  it('refus certain : le montant revient', async () => {
    world.order = { status: 400, body: { errorCode: 'INSUFFICIENT_BALANCE' } };
    expect((await buy(me, gift())).status).toBe('failed'); expect(bal).toMatchObject({ available: 50_000_000, tv_reserved: 0 }); expect(alerts).toHaveLength(1);
  });
  it('issue incertaine : fonds réservés, puis la tâche planifiée tranche', async () => {
    world.throwOrder = true;
    expect((await buy(me, gift())).status).toBe('pending'); expect(bal).toMatchObject({ available: 50_000_000 - PRICE, tv_reserved: PRICE });
    await sweepTv(); expect(order().status).toBe('successful'); expect(bal).toMatchObject({ tv_reserved: 0, tv_spent: PRICE });
  });
  it('code pas encore prêt : livraison en attente, puis livré', async () => {
    world.cards = [];
    const a = await buy(me, gift()); expect(a.status).toBe('awaiting_delivery'); await expect(codes('u1', a.id)).rejects.toMatchObject({ code: 'tv_code_unavailable' });
    world.cards = [{ pinCode: 'P' }]; await sweepTv(); expect(order()).toMatchObject({ status: 'successful', hasCode: true });
  });
  it('TV au Nigeria : abonné vérifié, corps signé, en cours tant que non livré, remboursable par l’administrateur', async () => {
    const r = await buy(me, { source: 'b', id: 'DSTV', country: 'NG', code: 'padi', subscriber: '1234 567 890', requestId: 'req-00000001', maxUnits: 20_000_000 });
    expect(r).toMatchObject({ status: 'processing', subscriber: '•••• 7890', customerName: 'Ada', priceUnits: 2_200_000 });
    const pay = world.calls.find(c => c.url.endsWith('/tv/pay'))!;
    expect(pay.init.headers.Encryption).toBe(crypto.createHmac('sha512', 'pk').update(pay.init.body).digest('hex'));
    await sweepTv(); expect(order().status).toBe('processing'); expect(bal.tv_reserved).toBe(2_200_000);
    await adminAction(r.id, 'refund'); await expect(adminAction(r.id, 'refund')).rejects.toMatchObject({ code: 'not_refundable' });
    expect(bal).toMatchObject({ available: 50_000_000, tv_reserved: 0 }); expect(order().status).toBe('refunded');
  });
  it('taux de change en désaccord : pas de vente', async () => {
    world.ngn = [1500, 900];
    await expect(price(await tvConfig(), { source: 'b', id: 'DSTV', country: 'NG', code: 'padi' })).rejects.toMatchObject({ code: 'fx_unavailable' });
  });
  it('respecte les fermetures par pays et par opérateur', async () => {
    expect((await operators(await tvConfig(), 'BJ')).map(o => o.name)).toEqual(['Canal+']);
    store['tv_settings/config'].off = ['r:9:BJ']; expect(await operators(await tvConfig(), 'BJ')).toEqual([]);
    store['tv_settings/config'].off = ['*:*:BJ']; await expect(buy(me, gift())).rejects.toMatchObject({ code: 'tv_offer_unavailable' });
  });
});
