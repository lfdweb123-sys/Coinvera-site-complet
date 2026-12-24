import { describe, expect, it, vi } from 'vitest';
const store: Record<string, any> = {}, sent: any[] = [];
const snap = (uid: string) => ({ docs: Object.entries(store).filter(([, v]) => v.uid === uid).map(([k, v]) => ({ data: () => v, ref: { delete: async () => { delete store[k]; } } })) });
vi.mock('@/lib/firebase-admin', () => ({
  db: { doc: (p: string) => ({ set: async (v: any) => { store[p] = v; }, get: async () => ({ data: () => store[p] }), delete: async () => { delete store[p]; } }), collection: () => ({ where: (_f: string, _o: string, uid: string) => ({ limit: () => ({ get: async () => snap(uid) }) }) }) },
  messaging: { sendEach: async (m: any[]) => { sent.push(...m); return { successCount: m.filter(x => !x.fid.startsWith('dead')).length, responses: m.map(x => (x.fid.startsWith('dead') ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true })) }; } },
}));
import { dropDevice, isFid, pushUser, saveDevice } from '@/lib/push';

describe('notifications push', () => {
  it('n’envoie qu’aux appareils du compte et de l’application, retire les appareils disparus', async () => {
    await saveDevice('u1', 'main', 'aaaaaaaaaaaaaaaaaaaaaa'); await saveDevice('u1', 'caisse', 'bbbbbbbbbbbbbbbbbbbbbb'); await saveDevice('u1', 'main', 'deadaaaaaaaaaaaaaaaaaa'); await saveDevice('u2', 'main', 'cccccccccccccccccccccc');
    expect(await pushUser('u1', 'main', { title: 'Paiement reçu' })).toBe(1);
    expect(sent.map(m => m.fid).sort()).toEqual(['aaaaaaaaaaaaaaaaaaaaaa', 'deadaaaaaaaaaaaaaaaaaa']);
    expect(store['push_devices/deadaaaaaaaaaaaaaaaaaa']).toBeUndefined();
  });
  it('on ne retire que ses propres appareils', async () => {
    await dropDevice('u1', 'cccccccccccccccccccccc'); expect(store['push_devices/cccccccccccccccccccccc']).toBeDefined();
    await dropDevice('u2', 'cccccccccccccccccccccc'); expect(store['push_devices/cccccccccccccccccccccc']).toBeUndefined();
  });
  it('refuse un identifiant fantaisiste', () => { expect(isFid('a/b')).toBe(false); expect(isFid('dXNlci1hcHAtaW5zdGFuY2U')).toBe(true); });
});
