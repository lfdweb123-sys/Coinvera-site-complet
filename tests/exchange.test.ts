import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
// Échange crypto : session, jeton partagé, notification signée, états. Aucun appel réel.
const { store, mails } = vi.hoisted(() => ({ store: {} as Record<string, any>, mails: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; } });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]), limit: () => query(name, f),
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => ({ ...store[p] }) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []) } };
});
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'enc:' + s, dec: (s: string) => s.slice(4) }));
vi.mock('@/lib/audit', () => ({ notify: async (_u: string, _t: string, b: string) => { mails.push(b); } }));
import { startSession, sweepExchange, webhook } from '@/lib/exchange/transak';

const calls: string[] = []; let partnerId = '', listed: any[] = [];
const json = (b: any) => new Response(JSON.stringify(b), { status: 200 });
vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
  calls.push(url);
  if (url.endsWith('/refresh-token')) return json({ data: { accessToken: 'TOKEN', expiresAt: Math.floor(Date.now() / 1000) + 7 * 86_400 } });
  if (url.endsWith('/auth/session')) { partnerId = JSON.parse(init.body).widgetParams.partnerOrderId; return json({ data: { widgetUrl: 'https://global.transak.com?sessionId=1' } }); }
  return json({ data: listed });
}));
const jwt = (body: any, key: string) => { const b = (x: any) => Buffer.from(JSON.stringify(x)).toString('base64url'); const h = b({ alg: 'HS256' }), p = b(body); return `${h}.${p}.${crypto.createHmac('sha256', key).update(`${h}.${p}`).digest('base64url')}`; };
const me = { uid: 'u1', email: 'a@b.co' };
const order = () => store[`exchange_orders/${partnerId}`];
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; calls.length = 0; mails.length = 0; listed = []; store['transak_settings/config'] = { on: true, apiKey: 'k', apiSecretEnc: 'enc:s' }; });
describe('échange crypto', () => {
  it('ouvre une session et ne redemande pas de jeton tant qu’il est valable', async () => {
    expect(await startSession(me, 'BUY', '1.1.1.1')).toContain('transak.com'); await startSession(me, 'SELL', '1.1.1.1');
    expect(calls.filter(u => u.endsWith('/refresh-token'))).toHaveLength(1);
  });
  it('n’accepte qu’une notification bien signée et ne recule jamais un état', async () => {
    await startSession(me, 'BUY', '1.1.1.1');
    const done = { webhookData: { id: 't1', partnerOrderId: partnerId, status: 'COMPLETED', fiatAmount: 50, fiatCurrency: 'EUR', cryptoCurrency: 'USDT', cryptoAmount: 52 } };
    await expect(webhook(jwt(done, 'faux'))).rejects.toMatchObject({ status: 401 }); expect(order().status).toBe('pending');
    await webhook(jwt(done, 'TOKEN')); await webhook(jwt(done, 'TOKEN'));
    await webhook(jwt({ webhookData: { ...done.webhookData, status: 'PROCESSING' } }, 'TOKEN'));
    expect(order()).toMatchObject({ status: 'completed', cryptoAmount: 52 }); expect(mails).toHaveLength(1);
  });
  it('rattrape un ordre par la tâche planifiée', async () => {
    await startSession(me, 'BUY', '1.1.1.1'); listed = [{ _id: 't2', partnerOrderId: partnerId, status: 'FAILED' }];
    await sweepExchange(); expect(order().status).toBe('failed');
  });
  it('désactivé sans clés', async () => { store['transak_settings/config'].on = false; await expect(startSession(me, 'BUY', 'x')).rejects.toMatchObject({ code: 'exchange_disabled' }); });
});
