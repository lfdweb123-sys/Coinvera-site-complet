import { describe, expect, it, vi } from 'vitest';
const store: Record<string, any> = {}, sent: any[] = [];
const snap = (uid: string) => ({ docs: Object.entries(store).filter(([, v]) => v.uid === uid).map(([k, v]) => ({ data: () => v, ref: { delete: async () => { delete store[k]; } } })) });
vi.mock('@/lib/firebase-admin', () => ({
  db: { doc: (p: string) => ({ set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, get: async () => ({ data: () => store[p] }), delete: async () => { delete store[p]; } }), collection: () => ({ where: (_f: string, _o: string, uid: string) => ({ limit: () => ({ get: async () => snap(uid) }) }) }) },
  messaging: { sendEach: async (m: any[]) => { sent.push(...m); return { successCount: m.filter(x => !x.fid.startsWith('dead')).length, responses: m.map(x => (x.fid.startsWith('dead') ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })) }; } },
}));
import { dropDevice, isFid, pushDestination, pushUser, saveDevice, signOutDevice } from '@/lib/push';

describe('notifications push', () => {
  it('n’envoie qu’aux appareils du compte et de l’application, retire les appareils disparus', async () => {
    await saveDevice('u1', 'main', 'aaaaaaaaaaaaaaaaaaaaaa'); await saveDevice('u1', 'caisse', 'bbbbbbbbbbbbbbbbbbbbbb'); await saveDevice('u1', 'main', 'deadaaaaaaaaaaaaaaaaaa'); await saveDevice('u2', 'main', 'cccccccccccccccccccccc');
    expect(await pushUser('u1', 'main', { title: 'Paiement reçu' })).toBe(1);
    expect(sent.map(m => m.fid).sort()).toEqual(['aaaaaaaaaaaaaaaaaaaaaa', 'deadaaaaaaaaaaaaaaaaaa']);
    expect(sent[0].data.url).toBe('/dashboard/transactions');
    expect(store['push_devices/deadaaaaaaaaaaaaaaaaaa']).toBeUndefined();
  });
  it('un appareil déconnecté reçoit toujours, mais sans le code', async () => {
    await saveDevice('u3', 'main', 'eeeeeeeeeeeeeeeeeeeeee'); await signOutDevice('u3', 'eeeeeeeeeeeeeeeeeeeeee'); sent.length = 0;
    expect(await pushUser('u3', 'main', { title: '123456 : code', safe: { title: 'Code disponible' } })).toBe(1);
    expect(sent[0].data.title).toBe('Code disponible');
  });
  it('associe les notifications aux pages concernées', () => {
    expect(pushDestination('Code reçu sur votre numéro')).toBe('/dashboard/mes-numeros');
    expect(pushDestination('Votre eSIM est prête')).toBe('/dashboard/esim');
    expect(pushDestination('Retrait terminé')).toBe('/dashboard/withdrawals');
    expect(pushDestination('Nouveau paiement reçu')).toBe('/dashboard/transactions');
    expect(pushDestination('Compte bancaire ouvert')).toBe('/dashboard/comptes-bancaires');
    expect(pushDestination('Carte virtuelle prête')).toBe('/dashboard/cards');
    expect(pushDestination('Paiement reçu', '', 'caisse')).toBe('/app');
  });
  it('on ne retire que ses propres appareils', async () => {
    await dropDevice('u1', 'cccccccccccccccccccccc'); expect(store['push_devices/cccccccccccccccccccccc']).toBeDefined();
    await dropDevice('u2', 'cccccccccccccccccccccc'); expect(store['push_devices/cccccccccccccccccccccc']).toBeUndefined();
  });
  it('refuse un identifiant fantaisiste', () => { expect(isFid('a/b')).toBe(false); expect(isFid('dXNlci1hcHAtaW5zdGFuY2U')).toBe(true); });
});
