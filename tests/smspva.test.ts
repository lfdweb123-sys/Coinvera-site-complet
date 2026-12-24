import { beforeEach, describe, expect, it, vi } from 'vitest';
// Faux Firestore en mémoire + faux SMSPVA : vérifie les écritures comptables, les remboursements et les cas d'échec des numéros de vérification (Activation V2), et la classification des erreurs des trois API.
const { store, ref, coll } = vi.hoisted(() => {
  const store: Record<string, any> = {};
  const ref = (p: string): any => ({ path: p, id: p.split('/').pop(), get: async () => ({ exists: p in store, data: () => store[p] }), update: async (u: any) => { store[p] = { ...(store[p] ?? {}), ...u }; }, set: async (u: any) => { store[p] = u; } });
  const coll = (c: string): any => ({ doc: (id = 'a' + Math.random().toString(36).slice(2)) => ref(`${c}/${id}`),
    where: (f: string, _o: string, v: any) => { const fs: [string, any][] = [[f, v]]; const q: any = { where: (f2: string, _o2: string, v2: any) => { fs.push([f2, v2]); return q; }, limit: () => q, get: async () => { const docs = Object.entries(store).filter(([k, d]) => k.startsWith(c + '/') && fs.every(([ff, vv]) => d?.[ff] === vv)).map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })); return { empty: !docs.length, docs }; } }; return q; } });
  return { store, ref, coll };
});
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: ref, collection: coll, runTransaction: async (fn: any) => fn({ get: async (r: any) => r.get(), set: (r: any, u: any, o?: any) => { store[r.path] = o?.merge ? { ...store[r.path], ...u } : u; }, update: (r: any, u: any) => { store[r.path] = { ...store[r.path], ...u }; }, create: (r: any, u: any) => { if (r.path in store) throw new Error('exists'); store[r.path] = u; } }) } }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS' } }));
vi.mock('@/lib/auth', () => ({ HttpError: class extends Error { constructor(public status: number, public code: string, public extra?: any) { super(code); } } }));
const notified: string[] = [], audits: string[] = [], alerts: string[] = []; vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: async (_u: string, t: string) => { notified.push(t); }, audit: async (_a: string, action: string) => { audits.push(action); } }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (s: string) => { alerts.push(s); } }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
import { adminRefund, assignOrder, cancelOrder, createOrder, getOrder, release, reportUsed, reuseOrder, sweep, syncMine, reconcileReview } from '@/lib/smspva/orders';
import { clearCache, chargeFor, toUnitsOrNull } from '@/lib/smspva/catalog';
import { rentFailure, emailFailure, actFailure } from '@/lib/smspva/api';

const CHARGE = 2_250_000;   // 0,75 $ SMSPVA + 200 % de marge (défaut de 20000 points de base) = 2,25 $
type H = (method: string, path: string) => [number, any] | 'throw' | null; let handler: H; const calls: string[] = [];
beforeEach(() => {
  clearCache(); for (const k of Object.keys(store)) delete store[k]; calls.length = 0; notified.length = 0; audits.length = 0; alerts.length = 0; process.env.SMSPVA_API_KEY = 'k'.repeat(32); delete process.env.SMSPVA_MARKUP_BPS;
  vi.stubGlobal('fetch', async (u: URL, init: any) => { const url = new URL(String(u)); const key = `${init?.method ?? 'GET'} ${url.pathname}${url.search}`; calls.push(key); const r = handler(init?.method ?? 'GET', url.pathname + url.search) ?? [404, {}]; if (r === 'throw') throw new Error('timeout'); return new Response(typeof r[1] === 'string' ? r[1] : JSON.stringify(r[1]), { status: r[0] }); });
  handler = () => [404, {}];
});
const fund = (m: string, available = 40e6) => { store[`balances/${m}`] = { available, reserved: 0, smspva_reserved: 0 }; };
const bal = (m: string) => store[`balances/${m}`];
const total = (m: string) => (bal(m).available ?? 0) + (bal(m).smspva_reserved ?? 0) + (bal(m).smspva_spent ?? 0);
const entries = () => Object.values(store).filter((e: any) => e?.lines) as any[];
const balanced = () => entries().every(e => e.lines.filter((l: any) => l.dir === 'debit').reduce((a: number, l: any) => a + l.amount, 0) === e.lines.filter((l: any) => l.dir === 'credit').reduce((a: number, l: any) => a + l.amount, 0));
const inp = (ref: string, extra: any = {}) => ({ ref, service: 'opt20', country: 'GB', ...extra });
const ok = (data: any) => [200, { statusCode: 200, data }] as [number, any];
const err = (status: number, type: string, extra: any = {}) => [status, { statusCode: status, error: { type, description: type }, ...extra }] as [number, any];
const NUM = { orderId: 7001, phoneNumber: '7350690992', countryCode: '+44', orderExpireIn: 900 };
const base = (path: string): [number, any] | null =>
  path.startsWith('/activation/serviceprice/GB/opt20') ? ok({ service: 'opt20', serviceDescription: 'WhatsApp', country: 'GB', price: '0.75', priceByOperators: { EE_UK: '0.80' } })
  : path.startsWith('/activation/countnumberscompact/GB') ? ok([{ Operator: 'EE_UK', Country: 'GB', Services: { opt20: 18 } }]) : null;
const buyOk = (extra?: H) => { handler = (m, path) => base(path) ?? (path.startsWith('/activation/number/GB/opt20') ? ok(NUM) : extra?.(m, path) ?? [404, {}]); };   // extra peut répondre null : 404
const withSms = (m: string, path: string): [number, any] | null => path === '/activation/sms/7001' ? ok({ sms: { code: '123456', fullText: 'Your code is 123456' }, orderId: 7001, orderExpireIn: 800 }) : null;

describe('tarification', () => {
  it('ajoute la marge en entiers et arrondit au-dessus', () => {
    expect(toUnitsOrNull('0.75')).toBe(750_000); expect(toUnitsOrNull('0')).toBeNull(); expect(toUnitsOrNull('abc')).toBeNull();
    expect(chargeFor(750_000, 20000)).toBe(2_250_000); expect(chargeFor(333_333, 20000)).toBe(999_999); expect(chargeFor(333_334, 20000)).toBe(1_000_002); expect(chargeFor(1_000_000, 0)).toBe(1_000_000);
  });
});
describe('achat et règlement', () => {
  it('réserve le montant, délivre le numéro, puis règle en revenu quand le code arrive', async () => {
    fund('u1'); buyOk(); const v = await createOrder('u1', inp('ref00000001'));
    expect(v).toMatchObject({ status: 'waiting', phone: '+447350690992', countryName: 'Royaume-Uni', serviceName: 'WhatsApp', refunded: false }); expect(v.priceUsd).toBe('2.25');
    expect(bal('u1')).toMatchObject({ available: 40e6 - CHARGE, smspva_reserved: CHARGE });
    expect(calls).toContain('GET /activation/number/GB/opt20');
    buyOk((m, p) => withSms(m, p));
    const r = await getOrder('u1', 'u1_ref00000001'); expect(r).toMatchObject({ status: 'received', code: '123456', canReuse: true });
    expect(bal('u1')).toMatchObject({ available: 40e6 - CHARGE, smspva_reserved: 0, smspva_spent: CHARGE }); expect(total('u1')).toBe(40e6); expect(balanced()).toBe(true);
    expect(entries().find(e => e.type === 'smspva_settle').lines).toContainEqual({ account: 'platform:revenue', dir: 'credit', amount: CHARGE });
  });
  it('refuse sans solde suffisant : rien n’est réservé ni acheté', async () => {
    fund('u2', CHARGE - 1); buyOk(); await expect(createOrder('u2', inp('ref00000002'))).rejects.toMatchObject({ status: 402, code: 'insufficient_balance' });
    expect(bal('u2').available).toBe(CHARGE - 1); expect(calls.some(c => c.includes('/activation/number/'))).toBe(false); expect(store['smspva_orders/u2_ref00000002']).toBeUndefined();
  });
  it('un double clic (même référence) ne débite et n’achète qu’une fois', async () => {
    fund('u3'); buyOk(); const a = await createOrder('u3', inp('ref00000003')), b = await createOrder('u3', inp('ref00000003'));
    expect(b.id).toBe(a.id); expect(bal('u3').smspva_reserved).toBe(CHARGE); expect(calls.filter(c => c.includes('/activation/number/')).length).toBe(1);
  });
  it('transmet l’opérateur et le type de réception, avec la clé en en-tête', async () => {
    fund('u4'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/GB/opt20/EE_UK') ? ok(NUM) : [404, {}]);
    await createOrder('u4', inp('ref00000004', { operator: 'EE_UK', voice: 2 })); expect(calls).toContain('GET /activation/number/GB/opt20/EE_UK?voice=2');
    expect(bal('u4').smspva_reserved).toBe(Math.ceil(800_000 * 3));   // prix de l'opérateur choisi (0,80 $) + 200 %
  });
  it('refuse les paramètres invalides avant toute réservation', async () => {
    fund('u5'); buyOk(); await expect(createOrder('u5', inp('ref00000005', { country: 'GBR' }))).rejects.toMatchObject({ status: 400 });
    await expect(createOrder('u5', inp('ref00000006', { service: 'a/b' }))).rejects.toMatchObject({ status: 400 }); expect(bal('u5').smspva_reserved).toBe(0);
  });
});
describe('échecs et remboursements', () => {
  it('aucun numéro (501) : remboursé aussitôt, erreur publique « no_free_phones »', async () => {
    fund('u6'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/') ? err(501, 'NUMBER_NOT_FOUND') : [404, {}]);
    await expect(createOrder('u6', inp('ref00000007'))).rejects.toMatchObject({ status: 409, code: 'no_free_phones' });
    expect(bal('u6')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(store['smspva_orders/u6_ref00000007']).toMatchObject({ status: 'failed', refunded: true }); expect(balanced()).toBe(true);
  });
  it('stock nul annoncé : refus sans rien réserver', async () => {
    fund('u7'); handler = (_m, p) => p.startsWith('/activation/countnumberscompact/GB') ? ok([{ Operator: 'EE_UK', Country: 'GB', Services: { opt20: 0 } }]) : base(p) ?? [404, {}];
    await expect(createOrder('u7', inp('ref00000008'))).rejects.toMatchObject({ status: 409, code: 'no_free_phones' }); expect(bal('u7').smspva_reserved).toBe(0);
  });
  it('achat refusé : l’erreur réelle de SMSPVA est conservée sur la commande et renvoyée, sans la clé API', async () => {
    fund('u8b'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/') ? [407, { statusCode: 407, error: { type: 'LOW_BALANCE', description: 'Not enough funds apikey=' + 'k'.repeat(32) } }] : [404, {}]);
    await expect(createOrder('u8b', inp('ref0000009b'))).rejects.toMatchObject({ code: 'numbers_unavailable', extra: { providerError: expect.stringContaining('LOW_BALANCE') } });
    const pe = store['smspva_orders/u8b_ref0000009b'].providerError as string; expect(pe).toContain('HTTP 407'); expect(pe).not.toContain('k'.repeat(32)); expect(getOrder).toBeDefined();
  });
  it('solde SMSPVA insuffisant (407) : l’utilisateur est remboursé, l’erreur publique reste neutre', async () => {
    fund('u8'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/') ? err(407, 'LOW_BALANCE') : [404, {}]);
    await expect(createOrder('u8', inp('ref00000009'))).rejects.toMatchObject({ status: 503, code: 'numbers_unavailable' }); expect(bal('u8')).toMatchObject({ available: 40e6, smspva_reserved: 0 });
  });
  it('réponse perdue (délai dépassé) : fonds gardés en « review », jamais remboursés à l’aveugle, remboursés après 20 minutes', async () => {
    fund('u9'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/') ? 'throw' : [404, {}]);
    const v = await createOrder('u9', inp('ref00000010')); expect(v.status).toBe('review'); expect(bal('u9').smspva_reserved).toBe(CHARGE); expect(await reconcileReview('u9_ref00000010')).toBe('pending');
    store['smspva_orders/u9_ref00000010'].requestedAt = Date.now() - 21 * 60_000; expect(await reconcileReview('u9_ref00000010')).toBe('released');
    expect(bal('u9')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(balanced()).toBe(true);
  });
  it('erreur serveur 503 à l’achat : issue incertaine, pas de remboursement immédiat', async () => {
    fund('u10'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/') ? err(503, 'SERVER_BUSY') : [404, {}]);
    expect((await createOrder('u10', inp('ref00000011'))).status).toBe('review'); expect(bal('u10').smspva_reserved).toBe(CHARGE);
  });
  it('délai dépassé sans code : annulation chez SMSPVA puis remboursement, une seule fois', async () => {
    fund('u11'); buyOk(); await createOrder('u11', inp('ref00000012')); const k = 'smspva_orders/u11_ref00000012'; store[k].expiresAt = Date.now() - 5 * 60_000;
    buyOk((_m, p) => p === '/activation/sms/7001' ? err(202, 'SMS_NOT_YET_RECEIVED') : p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null as any);
    await getOrder('u11', 'u11_ref00000012'); expect(store[k]).toMatchObject({ status: 'failed', error: 'timeout', refunded: true }); expect(calls).toContain('PUT /activation/cancelorder/7001');
    expect(bal('u11')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(await release('u11_ref00000012', 'timeout')).toBe(false); expect(total('u11')).toBe(40e6); expect(balanced()).toBe(true);
  });
  it('commande fermée chez SMSPVA (410) : remboursement', async () => {
    fund('u12'); buyOk(); await createOrder('u12', inp('ref00000013')); buyOk((_m, p) => p === '/activation/sms/7001' ? err(410, 'ORDER_CLOSED') : null as any);
    await getOrder('u12', 'u12_ref00000013'); expect(store['smspva_orders/u12_ref00000013']).toMatchObject({ status: 'failed', error: 'order_closed' }); expect(bal('u12').available).toBe(40e6);
  });
});
describe('annulation, signalement et sécurité', () => {
  it('annulation par l’utilisateur : PUT cancelorder puis remboursement', async () => {
    fund('u13'); buyOk(); await createOrder('u13', inp('ref00000014')); buyOk((_m, p) => p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null as any);
    expect(await cancelOrder('u13', 'u13_ref00000014')).toMatchObject({ status: 'failed', refunded: true }); expect(bal('u13').available).toBe(40e6);
  });
  it('« numéro inutilisable » : PUT blocknumber puis remboursement', async () => {
    fund('u14'); buyOk(); await createOrder('u14', inp('ref00000015')); buyOk((_m, p) => p === '/activation/blocknumber/7001' ? ok({ orderId: 7001 }) : null as any);
    expect(await reportUsed('u14', 'u14_ref00000015')).toMatchObject({ status: 'failed', error: 'number_used' }); expect(calls).toContain('PUT /activation/blocknumber/7001');
  });
  it('le code arrivé pendant l’annulation n’est pas remboursé : la commande est réglée', async () => {
    fund('u15'); buyOk(); await createOrder('u15', inp('ref00000016'));
    buyOk((_m, p) => p === '/activation/cancelorder/7001' ? err(405, 'INVALID_PARAMS') : p === '/activation/sms/7001' ? ok({ sms: { code: '654321', fullText: 'x 654321' }, orderId: 7001, orderExpireIn: 700 }) : null as any);
    expect(await cancelOrder('u15', 'u15_ref00000016')).toMatchObject({ status: 'received', code: '654321' }); expect(bal('u15')).toMatchObject({ smspva_reserved: 0, smspva_spent: CHARGE });
  });
  it('une commande n’est visible que de son propriétaire', async () => {
    fund('u16'); buyOk(); await createOrder('u16', inp('ref00000017')); await expect(getOrder('intrus', 'u16_ref00000017')).rejects.toMatchObject({ status: 404 }); await expect(cancelOrder('intrus', 'u16_ref00000017')).rejects.toMatchObject({ status: 404 });
  });
  it('le cron rembourse une commande expirée même sans visite de l’utilisateur', async () => {
    fund('u17'); buyOk(); await createOrder('u17', inp('ref00000018')); store['smspva_orders/u17_ref00000018'].expiresAt = Date.now() - 5 * 60_000;
    buyOk((_m, p) => p === '/activation/sms/7001' ? err(202, 'SMS_NOT_YET_RECEIVED') : p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null as any);
    expect((await sweep()).errors).toBe(0); expect(bal('u17').available).toBe(40e6);
  });
});
describe('rachat d’un numéro', () => {
  const received = async (m: string, r: string) => { fund(m); buyOk(); await createOrder(m, inp(r)); buyOk((mm, p) => withSms(mm, p) ?? null as any); await getOrder(m, `${m}_${r}`); };
  it('rachat : repeatnumber → statusphone → startsms → code, au même prix', async () => {
    await received('u18', 'ref00000019'); const NEW = { orderId: 7002, phoneNumber: '7350690992', countryCode: '+44', orderExpireIn: 900, price: 0.75 };
    handler = (m, p) => m === 'POST' && p === '/activation/repeatnumber/7350690992/opt20' ? ok(NEW) : p === '/activation/statusphone/7002' ? ok({ orderId: 7002, ready: true }) : p === '/activation/startsms/7002' ? ok({ orderId: 7002, orderExpireIn: 880 })
      : p === '/activation/sms/7002' ? ok({ sms: { code: '111222', fullText: 'c 111222' }, orderId: 7002, orderExpireIn: 800 }) : [404, {}];
    const v = await reuseOrder('u18', 'u18_ref00000019', 'ref00000020'); expect(v.status).toBe('preparing'); expect(bal('u18').smspva_reserved).toBe(CHARGE);
    expect((await getOrder('u18', 'u18_ref00000020')).status).toBe('waiting'); expect(await getOrder('u18', 'u18_ref00000020')).toMatchObject({ status: 'received', code: '111222' });
    expect(bal('u18')).toMatchObject({ smspva_reserved: 0, smspva_spent: CHARGE * 2 }); expect(balanced()).toBe(true);
  });
  it('NUMBER_NOT_READY (202) : même demande refaite plus tard, jamais deux commandes', async () => {
    await received('u19', 'ref00000021'); let n = 0;
    handler = (m, p) => { if (m === 'POST' && p.startsWith('/activation/repeatnumber/')) { n++; return n === 1 ? err(202, 'NUMBER_NOT_READY', { retryAfter: 30 }) : ok({ orderId: 7003, phoneNumber: '7350690992', countryCode: '+44', orderExpireIn: 900 }); } return [404, {}]; };
    const v = await reuseOrder('u19', 'u19_ref00000021', 'ref00000022'); expect(v.status).toBe('reserved'); const k = 'smspva_orders/u19_ref00000022'; expect(store[k].retryAt).toBeGreaterThan(Date.now());
    await getOrder('u19', 'u19_ref00000022'); expect(n).toBe(1);   // trop tôt : pas de nouvel appel
    store[k].retryAt = Date.now() - 1; await getOrder('u19', 'u19_ref00000022'); expect(n).toBe(2); expect(store[k]).toMatchObject({ status: 'preparing', providerId: 7003 });
  });
  it('rachat refusé si le numéro n’a pas livré de code', async () => {
    fund('u20'); buyOk(); await createOrder('u20', inp('ref00000023')); await expect(reuseOrder('u20', 'u20_ref00000023', 'ref00000024')).rejects.toMatchObject({ status: 409, code: 'reuse_unavailable' });
  });
});
describe('classification des erreurs des trois API', () => {
  const r = (http: number, j: any) => ({ http, j });
  it('Activation : 202 = attente, 402 = limite, 501/502 = aucun numéro seulement à l’achat', () => {
    expect(actFailure(r(202, { error: { type: 'SMS_NOT_YET_RECEIVED' } }))).toMatchObject({ code: 'sms_pending', definitive: true });
    expect(actFailure(r(202, { error: { type: 'NUMBER_NOT_READY' }, retryAfter: 30 }))).toMatchObject({ code: 'number_not_ready', retryAfter: 30 });
    expect(actFailure(r(202, { error: { type: 'PHONE_NOT_READY' } }))).toMatchObject({ code: 'phone_not_ready', retryAfter: 5 });
    expect(actFailure(r(402, { error: { type: 'RATELIMIT_EXCEED' } }))).toMatchObject({ code: 'provider_busy', definitive: true });
    expect(actFailure(r(501, {}), 'buy')).toMatchObject({ code: 'no_free_phones', definitive: true }); expect(actFailure(r(501, {}))).toMatchObject({ code: 'provider_unavailable', definitive: false });
    expect(actFailure(r(503, {}), 'buy')).toMatchObject({ definitive: false });
  });
  it('Location : status 0 est un échec même avec HTTP 200 ; NoNumbers est définitif', () => {
    expect(rentFailure(r(200, { status: 0, msg: 'NoNumbers' }))).toMatchObject({ code: 'no_free_phones', definitive: true });
    expect(rentFailure(r(200, { status: 0, msg: 'Order not found' }))).toMatchObject({ code: 'order_not_found', definitive: true });
    expect(rentFailure(r(200, { status: 0, msg: 'boom' }))).toMatchObject({ code: 'provider_error', definitive: true });
    expect(rentFailure(r(502, null))).toMatchObject({ definitive: false }); expect(rentFailure(r(200, null))).toMatchObject({ definitive: false });
  });
  it('E-mails : status 2 = aucune boîte ; status 0 = erreur définitive', () => {
    expect(emailFailure(r(200, { status: 2 }))).toMatchObject({ code: 'no_mailbox', definitive: true });
    expect(emailFailure(r(200, { status: 0, errormsg: 'Not enough balance', errorid: 5 }))).toMatchObject({ code: 'provider_balance', definitive: true });
    expect(emailFailure(r(504, null))).toMatchObject({ definitive: false });
  });
});

describe('solde SMSPVA, commandes abandonnées et attribution par l’administrateur', () => {
  it('solde SMSPVA inférieur au prix : refus AVANT toute réservation, alerte à l’exploitant', async () => {
    fund('f1'); buyOk((_m, p) => p === '/activation/balance' ? ok({ balance: '0.50' }) : null);
    await expect(createOrder('f1', inp('ref00000f01'))).rejects.toMatchObject({ status: 503 }); expect(bal('f1')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(calls.some(c => c.includes('/activation/number/'))).toBe(false); expect(alerts).toEqual(['Compte SMSPVA à recharger']);
  });
  it('solde SMSPVA suffisant ou illisible : l’achat se fait', async () => {
    fund('f2'); buyOk((_m, p) => p === '/activation/balance' ? ok({ balance: '10.00' }) : null); expect((await createOrder('f2', inp('ref00000f02'))).status).toBe('waiting');
    fund('f3'); buyOk((_m, p) => p === '/activation/balance' ? [503, {}] : null); expect((await createOrder('f3', inp('ref00000f03'))).status).toBe('waiting');
  });
  it('commande abandonnée : l’ouverture de l’historique rembourse après expiration, sans tâche planifiée', async () => {
    fund('f4'); buyOk(); await createOrder('f4', inp('ref00000f04')); store['smspva_orders/f4_ref00000f04'].expiresAt = Date.now() - 5 * 60_000;
    buyOk((m, p) => p === '/activation/sms/7001' ? err(202, 'SMS_NOT_YET_RECEIVED') : p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null);
    await syncMine('f4'); expect(store['smspva_orders/f4_ref00000f04']).toMatchObject({ status: 'failed', refunded: true }); expect(bal('f4')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(balanced()).toBe(true);
  });
  it('SMS reçu mais compte SMSPVA vide (407) : l’exploitant est alerté, l’utilisateur reste en attente puis est remboursé à l’expiration', async () => {
    fund('f5'); buyOk(); await createOrder('f5', inp('ref00000f05'));
    buyOk((_m, p) => p === '/activation/sms/7001' ? err(407, 'LOW_BALANCE') : null); await syncMine('f5'); expect(store['smspva_orders/f5_ref00000f05'].status).toBe('waiting'); expect(alerts).toContain('SMS reçu mais compte SMSPVA à recharger');
    store['smspva_orders/f5_ref00000f05'].expiresAt = Date.now() - 5 * 60_000; buyOk((_m, p) => p === '/activation/sms/7001' ? err(407, 'LOW_BALANCE') : p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null);
    await syncMine('f5'); expect(store['smspva_orders/f5_ref00000f05']).toMatchObject({ status: 'failed', refunded: true }); expect(bal('f5').available).toBe(40e6);
  });
  it('orderExpireIn absent : pas d’expiration immédiate (15 min par défaut)', async () => {
    fund('f6'); handler = (_m, p) => base(p) ?? (p.startsWith('/activation/number/GB/opt20') ? ok({ ...NUM, orderExpireIn: undefined }) : [404, {}]); await createOrder('f6', inp('ref00000f06'));
    expect(store['smspva_orders/f6_ref00000f06'].expiresAt - Date.now()).toBeGreaterThan(14 * 60_000);
  });
  it('remboursement admin d’une commande bloquée : une seule fois, annulée chez SMSPVA', async () => {
    fund('f7'); buyOk(); await createOrder('f7', inp('ref00000f07')); buyOk((_m, p) => p === '/activation/cancelorder/7001' ? ok({ orderId: 7001 }) : null);
    expect(await adminRefund('adm', 'f7_ref00000f07')).toBe(true); expect(await adminRefund('adm', 'f7_ref00000f07')).toBe(false); expect(bal('f7')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(calls).toContain('PUT /activation/cancelorder/7001'); expect(audits).toContain('smspva.refund'); expect(balanced()).toBe(true);
  });
  it('attribution : le numéro acheté chez SMSPVA apparaît chez l’utilisateur avec son code, sans aucun débit, et le rachat est facturé au prix du catalogue', async () => {
    store['merchants/u9'] = { email: 'a@b.co' }; fund('u9');
    handler = (_m, p) => base(p) ?? (p.startsWith('/activation/numberstatus/7350690992/opt20') ? ok({ number: '7350690992', orderId: 7001, countryCode: '+44' }) : p === '/activation/orders' ? ok({ orders: [] }) : p === '/activation/sms/7001' ? err(410, 'ORDER_CLOSED') : null);
    const r = await assignOrder('adm', { merchantId: 'u9', phone: '+44 7350 690992', service: 'opt20', country: 'gb', code: '490780' });
    expect(r).toMatchObject({ status: 'received', providerId: 7001, hasCode: true }); const o = store[`smspva_orders/${r.id}`]; expect(o).toMatchObject({ merchantId: 'u9', kind: 'assigned', code: '490780', chargeUnits: 0, national: '447350690992'.slice(2), country: 'GB', status: 'received' });
    expect(bal('u9')).toMatchObject({ available: 40e6, smspva_reserved: 0 }); expect(entries().length).toBe(0); expect(audits).toContain('smspva.assign'); expect(notified).toContain('Numéro ajouté à votre compte');
    expect((await assignOrder('adm', { merchantId: 'u9', phone: '7350690992', service: 'opt20', country: 'GB' })).id).toBe(r.id);   // rejouable : même commande
    const v = await getOrder('u9', r.id); expect(v).toMatchObject({ status: 'received', code: '490780', canReuse: true, priceUsd: '0.00', reusePriceUsd: '2.25' });
    buyOk((_m, p) => p.startsWith('/activation/repeatnumber/') ? ok({ orderId: 7002, phoneNumber: '7350690992', countryCode: '+44', orderExpireIn: 900, price: 0.75 }) : null);
    const re = await reuseOrder('u9', r.id, 'ref00000rb1'); expect(re.status).toBe('preparing'); expect(bal('u9')).toMatchObject({ available: 40e6 - CHARGE, smspva_reserved: CHARGE });
  });
  it('attribution : refuse un utilisateur inconnu ; une commande attribuée ne s’annule ni ne se rembourse', async () => {
    buyOk(); await expect(assignOrder('adm', { merchantId: 'nope', phone: '7350690992', service: 'opt20', country: 'GB' })).rejects.toMatchObject({ status: 404 });
    store['merchants/u8'] = {}; const r = await assignOrder('adm', { merchantId: 'u8', phone: '7350690992', service: 'opt20', country: 'GB', providerId: 7001, code: '111111' });
    await expect(adminRefund('adm', r.id)).rejects.toMatchObject({ status: 409 }); expect((await cancelOrder('u8', r.id)).status).toBe('received');
  });
  it('attribution sans code : en attente, le code est lu chez SMSPVA à l’ouverture de l’historique ; jamais de remboursement', async () => {
    store['merchants/u7'] = {}; buyOk((_m, p) => p === '/activation/orders' ? ok({ orders: [{ orderId: 7001, phoneNumber: 7350690992, countryCode: '+44', orderExpireIn: 600, service: 'opt20', country: 'GB', status: 'active' }] }) : p === '/activation/sms/7001' ? err(202, 'SMS_NOT_YET_RECEIVED') : null);
    const r = await assignOrder('adm', { merchantId: 'u7', phone: '7350690992', service: 'opt20', country: 'GB', providerId: 7001 }); expect(r.status).toBe('waiting');
    buyOk(withSms); await syncMine('u7'); expect(store[`smspva_orders/${r.id}`]).toMatchObject({ status: 'received', code: '123456' }); expect(entries().length).toBe(0);
  });
});
