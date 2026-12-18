import { describe, expect, it, vi } from 'vitest';
const added: any[] = [];
vi.mock('@/lib/firebase-admin', () => ({ adminAuth: { getUser: async () => ({ email: 'a@x.fr' }) }, db: { collection: () => ({ add: async (d: any) => { if (JSON.stringify(d, (_k, v) => v === undefined ? '__undef__' : v).includes('__undef__')) throw new Error('undefined'); added.push(d); } }) } }));
vi.mock('@/lib/brevo', () => ({ sendMail: async () => {}, esc: (s: string) => s, NAME_MARK: '%%NAME%%', greetName: () => undefined }));
import { audit } from '@/lib/audit';
describe('journal d’audit', () => {
  it('une valeur facultative absente ne fait pas échouer l’action', async () => { await audit('u', 'ticket.update', { id: 'T', status: undefined, replied: true }); expect(added[0].details).toEqual({ id: 'T', replied: true }); });
});
import { DEFINITIVE_TOKEN_ERRORS } from '@/lib/auth';
describe('session', () => {
  it('seuls les jetons réellement invalides déconnectent (401) ; une panne passagère non', () => {
    for (const c of ['auth/id-token-expired', 'auth/id-token-revoked', 'auth/argument-error']) expect(DEFINITIVE_TOKEN_ERRORS.has(c)).toBe(true);
    for (const c of ['auth/internal-error', 'app/network-error', 'auth/network-request-failed', undefined as any]) expect(DEFINITIVE_TOKEN_ERRORS.has(c)).toBe(false);
  });
});
