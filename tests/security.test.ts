import { beforeEach, describe, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => {
  const store = new Map<string, any>(); const cols: Record<string, any[]> = {};
  const doc = (path: string) => ({ path, get: async () => ({ exists: store.has(path), data: () => store.get(path), id: path.split('/').pop() }), set: async (d: any) => { store.set(path, d); }, update: async (d: any) => { store.set(path, { ...(store.get(path) ?? {}), ...d }); }, delete: async () => { store.delete(path); } });
  const db = { doc, collection: (c: string) => ({ add: async (d: any) => { (cols[c] ??= []).push(d); return { id: 'a' + (cols[c].length) }; }, get: async () => ({ docs: (c === 'admins' ? [...store.keys()].filter(k => k.startsWith('admins/')).map(k => ({ id: k.split('/')[1] })) : []) }), where: () => ({ where: () => ({ get: async () => ({ docs: [] }) }) }) }),
    runTransaction: async (fn: any) => fn({ get: async (r: any) => r.get(), set: (r: any, d: any) => { store.set(r.path, d); } }) };
  return { store, cols, db, mails: [] as string[] };
});
vi.mock('@/lib/firebase-admin', () => ({ db: h.db, adminAuth: {} }));
vi.mock('@/lib/admin-alert', () => ({ alertAdmins: async (s: string) => { h.mails.push(s); } }));
import { onRejected, onAdminProbe, onRateLimited, blockIp, ipIsBlocked, unlockAccount, unblockIp, PROBE_RE, isAttack, NO_FUNDS_LIMIT } from '@/lib/security';
beforeEach(() => { h.store.clear(); for (const k of Object.keys(h.cols)) delete h.cols[k]; h.mails.length = 0; h.store.set('merchants/u1', { email: 'u@x.fr', status: 'active' }); h.store.set('admins/adm', { email: 'a@x.fr' }); });
describe('verrouillage automatique', () => {
  it('sans aucun fonds, des actions nécessitant des fonds verrouillent le compte et préviennent l’admin', async () => {
    for (let i = 0; i < NO_FUNDS_LIMIT - 1; i++) await onRejected('insufficient_balance', 400, 'u1');
    expect(h.store.get('merchants/u1').securityLock).toBeUndefined();
    await onRejected('insufficient_balance', 400, 'u1');
    expect(h.store.get('merchants/u1').securityLock.kind).toBe('no_funds');
    expect(h.mails.length).toBe(1); expect(h.cols.security_alerts[0].status).toBe('open'); expect(h.cols.notifications.length).toBe(1);
  });
  it('un utilisateur qui a des fonds n’est pas verrouillé', async () => {
    h.store.set('balances/u1', { available: 500 });
    for (let i = 0; i < 6; i++) await onRejected('insufficient_balance', 400, 'u1');
    expect(h.store.get('merchants/u1').securityLock).toBeUndefined();
  });
  it('un administrateur n’est jamais verrouillé', async () => {
    h.store.set('merchants/adm', { email: 'a@x.fr' });
    expect(await onAdminProbe('adm')).toBe(false); expect(h.store.get('merchants/adm').securityLock).toBeUndefined();
  });
  it('appeler l’administration sans droit verrouille immédiatement', async () => { expect(await onAdminProbe('u1', '/api/admin/x')).toBe(true); expect(h.store.get('merchants/u1').securityLock.kind).toBe('admin_probe'); });
  it('le déblocage par l’administrateur retire le verrou', async () => { await onAdminProbe('u1'); await unlockAccount('u1'); expect(h.store.get('merchants/u1').securityLock).toBeNull(); });
  it('les requêtes invalides en rafale verrouillent', async () => { for (let i = 0; i < 40; i++) await onRejected('invalid_input', 400, 'u1'); expect(h.store.get('merchants/u1').securityLock.kind).toBe('fuzzing'); });
});
describe('blocage d’adresse IP', () => {
  it('bloque, détecte puis débloque', async () => {
    expect(await blockIp('203.0.113.9', 'scan', 'test')).toBe(true); expect(await ipIsBlocked('203.0.113.9')).toBe(true);
    await unblockIp('203.0.113.9'); await new Promise(r => setTimeout(r, 0)); expect(h.store.has('blocked_ips/203_0_113_9')).toBe(false);
  });
  it('la force brute (trop de refus de débit) bloque l’adresse', async () => { for (let i = 0; i < 15; i++) await onRateLimited('init_198.51.100.7'); expect(h.store.get('blocked_ips/198_51_100_7')?.kind).toBe('brute_force'); });
  it('ne bloque jamais une adresse inconnue', async () => { expect(await blockIp('x', 'scan', '')).toBe(false); });
  it('reconnaît les chemins de piratage classiques', () => {
    for (const p of ['/.env', '/wp-admin/x', '/.git/config', '/a/../../etc/passwd', '/phpmyadmin', '/a%00']) expect(PROBE_RE.test(p), p).toBe(true);
    for (const p of ['/dashboard', '/api/me', '/blog/environnement', '/pmax', '/pricing']) expect(PROBE_RE.test(p), p).toBe(false);
  });
});
describe('adresses malveillantes', () => {
  it('bloque les injections et la traversée de dossiers', () => {
    for (const [p, q] of [['/pricing', "?q=1'%20OR%20'1'='1"], ['/blog', '?s=%3Cscript%3Ealert(1)%3C/script%3E'], ['/x', '?id=1+UNION+SELECT+password'], ['/api/me', '?a[$ne]=1'], ['/api/caisse/pays/a%2F..%2Fb', ''], ['/x', '?f=%252e%252e%252fetc'], ['/x', '?u=javascript:alert(1)'], ['/x', '?h=${jndi:ldap://a}'], ['/.env', '']]) expect(isAttack(p, q), p + q).toBe(true);
  });
  it('laisse passer les adresses normales', () => {
    for (const [p, q] of [['/pricing', ''], ['/caisse/app/commandes', ''], ['/verification', '?next=%2Fdashboard%3Ftab%3Drental'], ['/blog', '?q=union+africaine+et+selection'], ['/caisse/p/AbC_123-xyz', '?pay=Ab12Cd34Ef56'], ['/.well-known/security.txt', ''], ['/helpcenter', "?q=l'argent+et+le+retrait"]]) expect(isAttack(p, q), p + q).toBe(false);
  });
});
