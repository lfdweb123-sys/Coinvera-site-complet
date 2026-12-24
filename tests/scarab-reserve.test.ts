import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => { const store: Record<string, any> = {};
  const ref = (p: string): any => ({ path: p, id: p.split('/').pop(), get: async () => ({ exists: p in store, data: () => store[p], id: p.split('/').pop() }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, delete: async () => { delete store[p]; } });
  const coll = (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`), where: (f: string, op: string, v: any) => ({ get: async () => ({ docs: Object.keys(store).filter(k => k.startsWith(c + '/')).filter(k => op === '==' ? store[k][f] === v : store[k][f] < v).map(k => ({ id: k.split('/').pop()!, data: () => store[k] })) }), limit() { return this; } }) });
  return { store, ref, coll, freeze: vi.fn(async (_u: string, id: string, a: string) => { store[`scarab_cards/${id}`].status = a === 'freeze' ? 'frozen' : 'active'; }), term: vi.fn(async () => {}), notify: vi.fn(async () => {}) }; });
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: h.ref, collection: h.coll } }));
vi.mock('@/lib/auth', () => ({ HttpError: class extends Error { constructor(public status: number, public code: string) { super(code); } } }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, notify: h.notify }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {} }));
vi.mock('@/lib/scarab/cards', () => ({ cardRef: (id: string) => h.ref(`scarab_cards/${id}`), freezeCard: h.freeze, terminateCard: h.term }));
import { reserveOf, enforceReserve, assertReserve, freezeAfterDecline, RESERVE_UNITS } from '@/lib/scarab/reserve';
const seed = (bal: any) => { for (const k of Object.keys(h.store)) delete h.store[k]; h.store['balances/u1'] = bal; h.store['scarab_cards/c1'] = { merchantId: 'u1', status: 'active', balanceMinor: 0 }; h.store['scarab_cards/c2'] = { merchantId: 'u1', status: 'active', balanceMinor: 0 }; h.freeze.mockClear(); h.term.mockClear(); h.notify.mockClear(); };
const DAY = 86_400_000;
describe('réserve de sécurité', () => {
  it('3,00 $ par défaut (deux frais de refus) ; crédit cartes pro compté ; négatif refusé', () => {
    expect(RESERVE_UNITS).toBe(3_000_000);
    expect(reserveOf({ available: 3_000_000 }).ok).toBe(true); expect(reserveOf({ available: 2_999_999 }).ok).toBe(false);
    expect(reserveOf({ available: 1_000_000, scarab_credit: 2_000_000 }).ok).toBe(true);
    expect(reserveOf({ available: -1, scarab_credit: 9_000_000 })).toMatchObject({ ok: false, negative: true, debt: 1 });
    expect(reserveOf(undefined)).toMatchObject({ ok: false, missing: 3_000_000 });
  });
  it('assertReserve refuse (402) sans réserve et laisse passer avec', async () => {
    seed({ available: 1_000_000 }); await expect(assertReserve('u1')).rejects.toMatchObject({ status: 402, code: 'reserve_required' });
    seed({ available: 5_000_000 }); await expect(assertReserve('u1')).resolves.toBeUndefined();
  });
  it('réserve manquante : cartes actives gelées (avec marque), une seule notification, sans doublon au 2ᵉ passage', async () => {
    seed({ available: 1_000_000 }); const o = await enforceReserve('u1'); expect(o.frozen).toBe(2); expect(h.store['scarab_cards/c1']).toMatchObject({ status: 'frozen', frozenByReserve: true }); expect(h.notify).toHaveBeenCalledTimes(1);
    const again = await enforceReserve('u1'); expect(again.frozen).toBe(0); expect(h.notify).toHaveBeenCalledTimes(1);
  });
  it('une carte gelée à la main par l’utilisateur n’est ni touchée ni dégelée', async () => {
    seed({ available: 5_000_000 }); h.store['scarab_cards/c1'].status = 'frozen'; await enforceReserve('u1'); expect(h.freeze).not.toHaveBeenCalled(); expect(h.store['scarab_cards/c1'].status).toBe('frozen');
  });
  it('réserve reconstituée : dégel automatique des seules cartes gelées par la réserve', async () => {
    seed({ available: 1_000_000 }); await enforceReserve('u1'); h.store['balances/u1'] = { available: 6_000_000 }; const o = await enforceReserve('u1');
    expect(o.unfrozen).toBe(2); expect(h.store['scarab_cards/c1']).toMatchObject({ status: 'active', frozenByReserve: false });
  });
  it('solde négatif : relances J+1, J+3, J+7 une seule fois chacune, cartes gelées, JAMAIS fermées', async () => {
    seed({ available: -2_000_000 }); const t0 = Date.now(); expect((await enforceReserve('u1', t0)).frozen).toBe(2); h.notify.mockClear();
    expect((await enforceReserve('u1', t0 + 1 * DAY + 1)).reminded).toBe(1); expect((await enforceReserve('u1', t0 + 1 * DAY + 2)).reminded).toBe(0);
    expect((await enforceReserve('u1', t0 + 3 * DAY + 1)).reminded).toBe(1); expect((await enforceReserve('u1', t0 + 7 * DAY + 1)).reminded).toBe(1);
    expect((await enforceReserve('u1', t0 + 30 * DAY)).reminded).toBe(0); expect(h.term).not.toHaveBeenCalled();
    expect(h.store['scarab_cards/c1'].status).toBe('frozen');
  });
  it('régularisation : la dette est effacée et aucune fermeture n’a lieu', async () => {
    seed({ available: -1_000_000 }); const t0 = Date.now(); await enforceReserve('u1', t0); expect(h.store['scarab_debts/u1']).toBeTruthy();
    h.store['balances/u1'] = { available: 4_000_000 }; await enforceReserve('u1', t0 + 9 * DAY); expect(h.store['scarab_debts/u1']).toBeUndefined(); expect(h.term).not.toHaveBeenCalled();
  });
  it('premier refus faute de fonds : la carte est gelée tout de suite, une seule fois, sans dégel automatique', async () => {
    seed({ available: 9_000_000 });
    expect(await freezeAfterDecline('u1', 'c1', 'insufficient_funds')).toBe(true); expect(h.store['scarab_cards/c1']).toMatchObject({ status: 'frozen', frozenByDecline: true });
    expect(await freezeAfterDecline('u1', 'c1', 'insufficient_funds')).toBe(false);   // déjà gelée
    await enforceReserve('u1'); expect(h.store['scarab_cards/c1'].status).toBe('frozen');   // le balayage ne la dégèle pas
    expect(h.store['scarab_cards/c2'].status).toBe('active');
  });
  it('refus sans rapport avec les fonds, carte d’un autre utilisateur ou motif absent', async () => {
    seed({ available: 9_000_000 }); expect(await freezeAfterDecline('u1', 'c1', 'incorrect_cvv')).toBe(false);
    expect(await freezeAfterDecline('autre', 'c1', 'insufficient_funds')).toBe(false); expect(h.store['scarab_cards/c1'].status).toBe('active');
    expect(await freezeAfterDecline('u1', 'c2', null)).toBe(true);   // motif non fourni : gel par précaution
  });
  it('une carte qui a encore des fonds (ou au solde inconnu) n’est jamais gelée par la réserve : une tentative sur carte gelée serait un refus facturé', async () => {
    seed({ available: 0 }); h.store['scarab_cards/c1'].balanceMinor = 2500; h.store['scarab_cards/c2'].balanceMinor = null;
    const o = await enforceReserve('u1'); expect(o.frozen).toBe(0); expect(h.freeze).not.toHaveBeenCalled(); expect(h.store['scarab_cards/c1'].status).toBe('active');
  });
});
