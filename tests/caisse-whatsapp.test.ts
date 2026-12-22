import { describe, expect, it, vi } from 'vitest';
const { store, ref, sent } = vi.hoisted(() => { const store: Record<string, any> = {};
  const ref = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, update: async (v: any) => { store[p] = { ...store[p], ...v }; } });
  return { store, ref, sent: [] as any[] }; });
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: ref, runTransaction: async (fn: any) => fn({ get: (r: any) => r.get(), set: (r: any, v: any, o?: any) => r.set(v, o), update: (r: any, v: any) => r.update(v), create: (r: any, v: any) => r.set(v) }) }, adminAuth: {} }));
vi.mock('@/lib/ratelimit', () => ({ rateLimit: async () => {} }));
vi.mock('@/lib/settings', () => ({ getSettings: async () => ({ whatsappRateCartUsd: 0.07, whatsappRateStatusUsd: 0.02, whatsappCodTemplate: 'cod', whatsappCaissePayTemplate: 'pay', whatsappCartTemplate: 'cart', whatsappLang: 'fr' }) }));
vi.mock('@/lib/fiat/rates', () => ({ liveRate: async () => 600 }));
vi.mock('@/lib/whatsapp', async o => ({ ...(await o() as object), sendWhatsAppTemplate: async (...a: any[]) => { sent.push(a); return { id: 'm' + sent.length }; } }));
import { sendOrderWa } from '@/lib/caisse/wa';
import { billDeliveredMessage } from '@/lib/whatsapp-billing';
const shop = (x: object = {}) => ({ uid: 'u1', name: 'Chez Ada', cc: 'BJ', cur: 'XOF', balance: 1000, waAuto: true, ...x }) as any;
describe('WhatsApp de la caisse', () => {
  it('envoie le lien, puis débite le portefeuille une seule fois à la livraison', async () => {
    store['caisse_shops/u1'] = { balance: 1000 };
    expect(await sendOrderWa('o1', { no: 1, phone: '01 97 00 11 22' }, shop(), 'cod')).toEqual({ sent: true });
    expect(sent[0][0]).toBe('2290197001122'); expect(sent[0][1]).toBe('pay'); expect(sent[0][3].slice(0, 2)).toEqual(['Chez Ada', '1']); expect(store['caisse_shops/u1'].balance).toBe(1000);
    await billDeliveredMessage('m1', 'delivered'); await billDeliveredMessage('m1', 'delivered');
    expect(store['caisse_shops/u1'].balance).toBe(988); expect(store['caisse_ledger/wa_m1']).toMatchObject({ kind: 'whatsapp', delta: -12 });
  });
  it('réserve le prix : pas de second envoi que le solde ne couvre pas', async () => {
    store['caisse_shops/u1'] = { balance: 15 };
    expect(await sendOrderWa('o3', { no: 3, phone: '01 97 00 11 22' }, shop(), 'cod')).toEqual({ sent: true });
    expect(await sendOrderWa('o4', { no: 4, phone: '01 97 00 11 22' }, shop(), 'cod')).toEqual({ sent: false, reason: 'funds' });
    await billDeliveredMessage(`m${sent.length}`, 'failed'); expect(store['caisse_shops/u1']).toMatchObject({ balance: 15, waHold: {} });
  });
  it('n’envoie rien tant que l’option n’est pas cochée', async () => { expect(await sendOrderWa('o5', { no: 5, phone: '01 97 00 11 22' }, shop({ waAuto: undefined }), 'cod')).toEqual({ sent: false, reason: 'off' }); });
  it('n’envoie rien sans solde ou si désactivé ; gratuit pour le compte de test', async () => {
    store['caisse_shops/u1'] = { balance: 0 }; const n = sent.length;
    expect(await sendOrderWa('o2', { no: 2, phone: '01 97 00 11 22' }, shop(), 'cart')).toEqual({ sent: false, reason: 'funds' });
    expect(await sendOrderWa('o2', { no: 2, phone: '01 97 00 11 22' }, shop({ waAuto: false }), 'cart')).toEqual({ sent: false, reason: 'off' });
    expect(await sendOrderWa('o2', { no: 2, phone: '01 97 00 11 22' }, shop({ tester: true }), 'cart')).toEqual({ sent: true });
    await billDeliveredMessage(`m${sent.length}`, 'delivered'); expect(store['caisse_shops/u1'].balance).toBe(0); expect(sent).toHaveLength(n + 1);
  });
});
