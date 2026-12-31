import { beforeEach, describe, expect, it, vi } from 'vitest';
// Appels traduits : réservation puis décompte à la minute, forfaits, un seul appel à la fois, audio jamais au-delà du temps réel, jeton signé. Aucun appel réel.
const { store, bal, ledger } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, ledger: [] as any[] }));
vi.mock('@/lib/firebase-admin', () => {
  let auto = 0;
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, delete: async () => { delete store[p]; }, onSnapshot: () => () => {} });
  const query = (name: string, f: [string, any][]): any => ({ where: (k: string, _o: string, v: any) => query(name, [...f, [k, v]]), limit: () => query(name, f), doc: (id?: string) => doc(`${name}/${id ?? 'auto' + ++auto}`), onSnapshot: () => () => {},
    get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && f.every(([k, v]) => store[p][k] === v)).map(p => ({ id: p.split('/')[1], data: () => ({ ...store[p] }), ref: doc(p) })) }) });
  return { db: { doc, collection: (n: string) => query(n, []), runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; }, set: (r: any, v: any, o?: any) => { store[r.path] = o?.merge ? { ...store[r.path], ...v } : v; } }) } };
});
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: (_t: any, id: string, _m: string, type: string, lines: any[]) => {
  const sum = (dir: string) => lines.filter(l => l.dir === dir).reduce((a, l) => a + l.amount, 0); if (sum('debit') !== sum('credit')) throw new Error('unbalanced'); ledger.push({ id, type, lines }); } }));
vi.mock('@/lib/apikey', () => ({ enc: (s: string) => 'enc:' + s, dec: (s: string) => s.slice(4) }));

import { minutePrice, DEFAULTS, sellablePlans } from '@/lib/calls/config';
import { mulawDecode, mulawEncode, pcmToPhone, phoneToPcm } from '@/lib/calls/audio';
import { checkLeg, signLeg } from '@/lib/calls/token';
import { buyPlan, createSession, join, load, settle, stop, sweepTranslate, touch } from '@/lib/calls/sessions';
import { relay } from '@/lib/calls/relay';

process.env.API_SECRET_ENC_KEY = 'b'.repeat(64);
const MIN = minutePrice(DEFAULTS), START = 100_000_000;
const input = (n = 1) => ({ requestId: 'req-0000000' + n, mode: 'app' as const, myLang: 'fr', peerLang: 'en', maxMinutes: 10, history: false, consent: true, maxPerMinuteUnits: MIN.sell });
const ID = 'u1_req-00000001';
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]; for (const k of Object.keys(bal)) delete bal[k]; ledger.length = 0; bal.available = START;
  store['translate_settings/config'] = { on: true, openaiKeyEnc: 'enc:sk-test', plans: [{ id: 'h1', name: '1 heure', minutes: 60, days: 30, priceUsd: 6 }, { id: 'loss', name: 'x', minutes: 60, days: 30, priceUsd: 1 }] };
});
describe('prix et audio', () => {
  it('garde une marge et masque les forfaits à perte', () => {
    expect(MIN.sell).toBeGreaterThanOrEqual(Math.ceil(MIN.cost / 0.99));
    expect(sellablePlans({ ...DEFAULTS, plans: store['translate_settings/config'].plans }).map(p => p.id)).toEqual(['h1']);
  });
  it('convertit le son du téléphone', () => {
    for (const s of [-20000, -100, 0, 100, 20000]) expect(Math.abs(mulawDecode(mulawEncode(s)) - s)).toBeLessThan(Math.abs(s) * 0.07 + 10);
    const phone = Buffer.alloc(160, mulawEncode(1000)); expect(phoneToPcm(phone).length).toBe(960); expect(pcmToPhone(phoneToPcm(phone)).length).toBe(160);
  });
  it('refuse un jeton modifié ou expiré', () => {
    const t = signLeg(ID, 'a'); expect(checkLeg(t)).toEqual({ id: ID, leg: 'a' });
    expect(checkLeg(t.replace('.a.', '.b.'))).toBeNull(); expect(checkLeg(signLeg(ID, 'a', -1))).toBeNull();
  });
});
describe('décompte', () => {
  it('réserve, facture les minutes traitées et rend le reste une seule fois', async () => {
    await createSession('u1', input()); await createSession('u1', input());
    expect(bal.available).toBe(START - 10 * MIN.sell);
    await expect(createSession('u1', input(2))).rejects.toMatchObject({ code: 'translate_busy' });
    await touch(ID, 'a', 'c1', 0, true); await touch(ID, 'b', 'c2', 0, true); await touch(ID, 'a', 'c1', 90);
    await stop('u1', ID); await settle(ID);
    expect(bal).toMatchObject({ available: START - 2 * MIN.sell, translate_reserved: 0, translate_spent: 2 * MIN.sell });
  });
  it('rend tout si personne ne rejoint, et l’appel reste privé', async () => {
    await createSession('u1', input()); store[`translate_sessions/${ID}`].createdAtMs -= 40 * 60_000;
    await expect(load('u2', ID)).rejects.toMatchObject({ status: 404 });
    expect((await sweepTranslate()).closed).toBe(1); expect(bal.available).toBe(START);
  });
  it('demande le consentement et n’accepte que deux participants', async () => {
    await createSession('u1', input()); const { code } = store[`translate_sessions/${ID}`];
    await expect(join('u2', code, { consent: false, history: false })).rejects.toMatchObject({ code: 'translate_consent' });
    await join('u2', code, { consent: true, history: false });
    await expect(join('u3', code, { consent: true, history: false })).rejects.toMatchObject({ code: 'translate_full' });
  });
  it('consomme le forfait avant le solde et rend les minutes non utilisées', async () => {
    await buyPlan('u1', 'h1', 'req-plan0001', 6_000_000); await buyPlan('u1', 'h1', 'req-plan0001', 6_000_000);
    expect(bal.available).toBe(START - 6_000_000);
    await createSession('u1', input()); expect(bal.available).toBe(START - 6_000_000);
    await touch(ID, 'a', 'c1', 0, true); await touch(ID, 'a', 'c1', 61); await stop('u1', ID);
    expect(store['translate_wallets/u1'].seconds).toBe(58 * 60);
  });
});
describe('passerelle audio', () => {
  it('n’envoie jamais plus de son que le temps réel', async () => {
    await createSession('u1', input()); store[`translate_sessions/${ID}`].aliveB = Date.now();
    const handlers: Record<string, any> = {}, upstream: any[] = [], upHandlers: Record<string, any> = {};
    const ws = { readyState: 1, send: () => {}, close: () => {}, on: (e: string, f: any) => { handlers[e] = f; } };
    let snap: any;
    const { db } = await import('@/lib/firebase-admin'); const real = db.doc;
    vi.spyOn(db, 'doc').mockImplementation((p: string) => ({ ...(real as any)(p), onSnapshot: (f: any) => { snap = f; return () => {}; } }) as any);
    relay(ws as any, () => ({ readyState: 1, send: (d: string) => upstream.push(JSON.parse(d)), close: () => {}, on: (e: string, f: any) => { upHandlers[e] = f; } }));
    handlers.message(JSON.stringify({ type: 'hello', token: signLeg(ID, 'a') }));
    await vi.waitFor(() => expect(snap).toBeDefined());
    snap({ data: () => ({ ...store[`translate_sessions/${ID}`], aliveB: Date.now() }) }); upHandlers.open();
    const second = Buffer.alloc(48_000).toString('base64');
    for (let i = 0; i < 10; i++) handlers.message(JSON.stringify({ type: 'audio', data: second.slice(0, 64_000) }));
    const sent = upstream.filter(x => x.type === 'session.input_audio_buffer.append').length;
    expect(upstream[0].session.audio.output.language).toBe('en'); expect(sent).toBeGreaterThan(0); expect(sent).toBeLessThanOrEqual(3);
    handlers.close();
    vi.restoreAllMocks();
  });
});
