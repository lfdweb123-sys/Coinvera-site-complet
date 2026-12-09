import { beforeEach, describe, expect, it, vi } from 'vitest';
// Choix du moyen de paiement par le client : carte (prestataire historique) ou crypto (ScarabPay).
const { store, created } = vi.hoisted(() => ({ store: {} as Record<string, any>, created: [] as any[] }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] }), update: async (u: any) => { store[p] = { ...store[p], ...u }; } }),
  runTransaction: async (fn: any) => fn({ get: async (r: any) => r.get(), update: (r: any, u: any) => { store[r.path] = { ...store[r.path], ...u }; } }) } }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'TS' } }));
vi.mock('@/lib/ratelimit', () => ({ rateLimit: async () => {}, ipOf: () => '1.1.1.1' }));
vi.mock('@/lib/log', () => ({ info: () => {}, warn: () => {}, error: () => {} }));
vi.mock('@/lib/collect', async () => { const a = await vi.importActual<any>('@/lib/collect'); return { ...a, createCollection: async (mode: string, b: any) => { created.push({ mode, ...b }); if (b.method === 'crypto') return { id: 'inv_abc123', checkoutUrl: 'https://crypto.example/pay/inv_abc123' }; return { id: '4455', checkoutUrl: 'https://card.example/pay/4455' }; } }; });
import { GET } from '@/app/pay/choose/[tx]/route';
const TX = 'txAAAAAAAAAAAAAAAAAA';
const open = (q = '', tx = TX, nonce?: string) => GET(new Request(`https://www.coinvera.me/pay/choose/${tx}${q}`, { headers: nonce ? { 'x-nonce': nonce } : {} }), { params: Promise.resolve({ tx }) });
const seed = (o: any = {}) => { store[`transactions/${TX}`] = { merchantId: 'm1', amount: 20e6, mode: 'live', status: 'pending', title: 'Plan <b>Gold</b>', createdAt: { toMillis: () => Date.now() }, ...o }; };
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; created.length = 0; process.env.PROCESSOR_BASE_URL = 'https://p.example'; process.env.PROCESSOR_API_KEY = 'pk'; process.env.PROCESSOR_TEST_API_KEY = 'pt'; process.env.SCARABPAY_API_KEY = 'sk_live_' + 'a'.repeat(30); delete process.env.COLLECTION_PROVIDER; });
describe('choix du moyen de paiement', () => {
  it('propose les deux moyens, échappe le titre et le nom marchand, applique le jeton CSP, ne crée rien avant le choix', async () => {
    seed(); store['merchants/m1'] = { company: 'Boutique <i>X</i>' }; const r = await open(); const h = await r.text(); expect(r.status).toBe(200);
    expect(h).toContain('Carte bancaire'); expect(h).toContain('Crypto-monnaie'); expect(h).toContain('viewport-fit=cover'); expect(h).toContain('@media (max-width:420px)'); expect(h).toContain('Plan &lt;b&gt;Gold&lt;/b&gt;'); expect(h).not.toContain('<b>Gold</b>'); expect(h).toContain('Boutique &lt;i&gt;X&lt;/i&gt;'); expect(h).not.toContain('<i>X</i>'); expect(created.length).toBe(0); expect(store[`transactions/${TX}`].processorChargeId).toBeUndefined();
  });
  it('feuille de style portant le jeton CSP de la requête', async () => { seed(); expect(await (await open('', TX, 'abc123')).text()).toContain('<style nonce="abc123">'); });
  it('carte : crée chez le prestataire historique, mémorise le moyen, redirige', async () => {
    seed(); const r = await open('?method=card'); expect(r.status).toBe(303); expect(r.headers.get('location')).toBe('https://card.example/pay/4455');
    expect(created).toEqual([expect.objectContaining({ method: 'card', txId: TX, amount: 20 })]); expect(store[`transactions/${TX}`]).toMatchObject({ processorChargeId: '4455', method: 'card', checkoutUrl: 'https://card.example/pay/4455' });
  });
  it('crypto : crée une facture ScarabPay (identifiant inv_…)', async () => {
    seed(); const r = await open('?method=crypto'); expect(r.headers.get('location')).toBe('https://crypto.example/pay/inv_abc123'); expect(store[`transactions/${TX}`]).toMatchObject({ processorChargeId: 'inv_abc123', method: 'crypto' });
  });
  it('un seul moyen par paiement : rouvrir ou changer de moyen renvoie vers le même, sans second paiement', async () => {
    seed(); await open('?method=card'); const r = await open('?method=crypto'); expect(r.headers.get('location')).toBe('https://card.example/pay/4455'); expect((await open()).headers.get('location')).toBe('https://card.example/pay/4455'); expect(created.length).toBe(1);
  });
  it('un seul moyen disponible : redirection directe sans page de choix', async () => {
    delete process.env.SCARABPAY_API_KEY; seed(); expect((await open()).headers.get('location')).toBe('https://card.example/pay/4455');
    delete process.env.PROCESSOR_API_KEY; process.env.SCARABPAY_API_KEY = 'sk_live_' + 'a'.repeat(30); store[`transactions/${TX}`] = { ...store[`transactions/${TX}`], checkoutUrl: undefined, processorChargeId: undefined }; expect((await open()).headers.get('location')).toBe('https://crypto.example/pay/inv_abc123');
  });
  it('crypto non proposée : sous 1 $, montant sans centime exact, essais gratuits (test), ou COLLECTION_PROVIDER=processor', async () => {
    seed({ amount: 0.5e6 }); expect(await (await open()).text()).not.toContain('Crypto-monnaie');   // un seul moyen : redirection carte
    seed({ mode: 'test' }); expect((await open()).headers.get('location')).toBe('https://card.example/pay/4455'); expect(created.at(-1)).toMatchObject({ method: 'card', mode: 'test' });
    seed(); process.env.COLLECTION_PROVIDER = 'processor'; expect((await open('?method=crypto')).headers.get('location')).toBe('https://card.example/pay/4455');
  });
  it('refuse un paiement inconnu, déjà réglé, expiré ou trop ancien', async () => {
    expect((await open()).status).toBe(404); seed({ status: 'confirmed' }); expect(await (await open()).text()).toContain('déjà réglé'); seed({ status: 'expired' }); expect((await open()).status).toBe(410);
    seed({ createdAt: { toMillis: () => Date.now() - 51 * 60_000 } }); expect((await open()).status).toBe(410); expect((await open('', 'bad!')).status).toBe(404); expect(created.length).toBe(0);
  });
  it('aucun moyen configuré : 503 ; création en cours (verrou) : page d’attente sans second appel', async () => {
    delete process.env.SCARABPAY_API_KEY; delete process.env.PROCESSOR_API_KEY; seed(); expect((await open()).status).toBe(503);
    process.env.PROCESSOR_API_KEY = 'pk'; seed({ choosingUntil: Date.now() + 20_000 }); expect((await open('?method=card')).status).toBe(202); expect(created.length).toBe(0);
  });
});
