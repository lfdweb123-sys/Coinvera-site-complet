import { beforeEach, describe, expect, it, vi } from 'vitest';
// VPN et IP fixes : débit unique, refus, issue incertaine, identifiants réservés à l'acheteur, expiration. Aucun appel réel.
const { store, bal, mails } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, mails: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; } });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]), limit: () => query(name, f),
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => ({ ...store[p] }) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []), runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: () => {} }));
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'enc:' + Buffer.from(s).toString('base64'), dec: (s: string) => Buffer.from(s.slice(4), 'base64').toString() }));
vi.mock('@/lib/audit', () => ({ notify: async (_u: string, t: string, b: string) => { mails.push(t + ' ' + b); } }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async () => {} }));

import { access, addMonths, buy, renew, sweepSubs } from '@/lib/subs/orders';

const e = (s: string) => 'enc:' + Buffer.from(s).toString('base64');
const world = { api: 1, down: false, status: 'confirmed', calls: [] as { url: string; method: string; body: any; headers: any }[] };
const json = (b: any, status = 200) => new Response(JSON.stringify(b), { status });
const ipOrder = () => ({ id: 42, status: world.status, expire_date: new Date(Date.now() + 30 * 86_400_000).toISOString(), proxy_data: { ports: { socks5: 1 }, proxies: world.status === 'confirmed' ? ['1.2.3.4:1:u:IPSECRET'] : [] } });
vi.stubGlobal('fetch', vi.fn(async (url: string, init: any = {}) => {
  world.calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
  if (url.startsWith('https://api.wlvpn.com')) { if (world.down) throw new Error('timeout'); return json({ api_status: world.api }); }
  if (url.endsWith('/products')) return json({ data: [{ id: 9, name: 'Static', plans: [{ id: 1, name: '30 Days', min_quantity: 1 }], locations: [{ id: 5, name: 'France', available_proxies_count: 3 }], questions: [{ id: 7, text: 'Usage ?', is_required: true }] }] });
  if (url.includes('calculate-pricing')) return json({ price_with_vat: 3 });
  if (url.endsWith('/orders') || url.endsWith('/orders/42')) return json(ipOrder());
  return json({}, 404);
}));
const vpnBuy = (over: any = {}) => buy('u1', { kind: 'vpn', months: 3, requestId: 'req-00000001', maxUnits: 50_000_000, termsAccepted: true, ...over });
const ipBuy = (answers: Record<string, string> = { '7': 'tests' }) => buy('u1', { kind: 'ip', productId: 9, planId: 1, locationId: 5, answers, requestId: 'req-00000002', maxUnits: 50_000_000, termsAccepted: true });
const PRICE = 7_200_000;   // 3 mois à 2 $, marge 20 %
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; mails.length = 0; Object.assign(world, { api: 1, down: false, status: 'confirmed', calls: [] }); bal.available = 100_000_000;
  store['subs_settings/config'] = { vpnOn: true, vpnKeyEnc: e('KEY'), vpnGroupId: '2', vpnMonthlyUsd: 2, vpnAppUrl: 'https://app.example', ipOn: true, ipTokenEnc: e('TOK'), marginBps: 2000, minMarginUsd: 0.5 };
});
const vpnDoc = () => store['subscriptions/u1_req-00000001'];
describe('VPN', () => {
  it('crée le compte une seule fois et garde le mot de passe secret', async () => {
    const a = await vpnBuy(); await vpnBuy();
    expect(a).toMatchObject({ status: 'active', priceUnits: PRICE }); expect(world.calls).toHaveLength(1);
    expect(world.calls[0]).toMatchObject({ url: 'https://api.wlvpn.com/v2/customers', method: 'POST', body: { acct_group_id: '2' } });
    expect(world.calls[0].headers.Authorization).toBe('Basic ' + Buffer.from('api-key:KEY').toString('base64'));
    expect(bal).toMatchObject({ subs_spent: PRICE, subs_reserved: 0 });
    const acc: any = await access('u1', a.id); expect(acc.password).toHaveLength(14); expect(JSON.stringify(a) + mails.join()).not.toContain(acc.password);
    await expect(access('autre', a.id)).rejects.toMatchObject({ status: 404 });
  });
  it('refus : remboursé ; sans réponse : fonds réservés', async () => {
    world.api = 0; expect((await vpnBuy()).status).toBe('failed'); expect(bal).toMatchObject({ available: 100_000_000, subs_reserved: 0 });
    world.down = true; expect((await vpnBuy({ requestId: 'req-00000009' })).status).toBe('pending'); expect(bal.subs_reserved).toBe(PRICE);
  });
  it('n’est pas vendu sans lien d’application, ni sans les règles acceptées', async () => {
    await expect(vpnBuy({ termsAccepted: false })).rejects.toMatchObject({ code: 'subs_terms_required' });
    store['subs_settings/config'].vpnAppUrl = ''; await expect(vpnBuy()).rejects.toMatchObject({ code: 'subs_disabled' });
  });
  it('suspend à l’expiration puis réactive au renouvellement', async () => {
    const a = await vpnBuy(); vpnDoc().expiresAt = Date.now() - 1;
    await sweepSubs(); expect(vpnDoc().status).toBe('expired'); expect(world.calls.at(-1)!.body).toEqual({ action: 'suspend' });
    const r = await renew('u1', a.id, { requestId: 'renew-000001', maxUnits: 50_000_000, months: 1 });
    expect(r.status).toBe('active'); expect(world.calls.slice(-2).map(c => c.body.action)).toEqual(['unsuspend', 'renew']); expect(bal.subs_spent).toBe(PRICE + 2_500_000);
  });
  it('ajoute des mois sans déborder sur le mois suivant', () => { expect(new Date(addMonths(Date.UTC(2027, 0, 31), 1)).toISOString().slice(0, 10)).toBe('2027-02-28'); });
});
describe('IP fixe', () => {
  it('exige les réponses, puis livre les accès chiffrés', async () => {
    await expect(ipBuy({})).rejects.toMatchObject({ code: 'subs_answers_required' });
    const a = await ipBuy(); expect(a).toMatchObject({ status: 'active', priceUnits: 3_600_000 });
    expect(store['subscriptions/u1_req-00000002'].accessEnc).not.toContain('IPSECRET');
    expect(((await access('u1', a.id)) as any).proxies).toEqual(['1.2.3.4:1:u:IPSECRET']);
  });
  it('en préparation : fonds réservés, puis activée par la tâche planifiée', async () => {
    world.status = 'in-progress'; expect((await ipBuy()).status).toBe('processing'); expect(bal.subs_reserved).toBe(3_600_000);
    world.status = 'confirmed'; await sweepSubs(); expect(store['subscriptions/u1_req-00000002'].status).toBe('active'); expect(bal.subs_spent).toBe(3_600_000);
  });
  it('commande non payée chez le fournisseur : remboursée', async () => { world.status = 'unpaid'; expect((await ipBuy()).status).toBe('failed'); expect(bal.available).toBe(100_000_000); });
});
