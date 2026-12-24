import { beforeEach, describe, expect, it, vi } from 'vitest';
// Menus de la barre latérale utilisateur : ordre, menus verrouillés, lecture tolérante et validation de l'API d'administration.
const { store, audits } = vi.hoisted(() => ({ store: {} as Record<string, any>, audits: [] as string[] }));
vi.mock('@/lib/firebase-admin', () => ({ db: { doc: (p: string) => ({ get: async () => { if (p === 'boom') throw new Error('x'); return { exists: p in store, data: () => store[p] }; }, set: async (v: any) => { store[p] = v; } }) } }));
vi.mock('@/lib/auth', () => ({ requireAdmin: async () => ({ uid: 'adm' }), fail: (e: any) => Response.json({ error: e?.message }, { status: 500 }) }));
vi.mock('@/lib/audit', () => ({ notifyQuiet: async () => {}, audit: async (_a: string, action: string) => { audits.push(action); } }));
import { DISABLEABLE_MENUS, LOCKED_MENUS, USER_GROUPS, disabledMenus } from '@/lib/menus';
import { GET, PUT } from '@/app/api/admin/menus/route';
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; audits.length = 0; });
const put = (b: unknown) => PUT(new Request('https://x', { method: 'PUT', body: JSON.stringify(b) }));
describe('menus utilisateur', () => {
  it('SMSPVA est placé avant WhatsApp & Telegram', () => { const t = USER_GROUPS.find(g => g.title === 'Trésorerie')!.items.map(i => i[0]); expect(t.indexOf('/smspva')).toBeGreaterThan(-1); expect(t.indexOf('/smspva')).toBeLessThan(t.indexOf('/numeros')); });
  it('Overview, paramètres et support ne se désactivent jamais', () => { for (const h of LOCKED_MENUS) expect(DISABLEABLE_MENUS).not.toContain(h); expect(DISABLEABLE_MENUS).toContain('/smspva'); });
  it('lecture : ignore les valeurs inconnues ou verrouillées ; aucun menu désactivé si rien n’est enregistré', async () => {
    expect(await disabledMenus()).toEqual([]); store['admin_settings/menus'] = { disabled: ['/smspva', '/settings', '/inconnu', 3] }; expect(await disabledMenus()).toEqual(['/smspva']);
  });
  it('enregistre, journalise, et refuse un menu verrouillé ou inconnu', async () => {
    expect((await put({ disabled: ['/smspva', '/proxnum', '/smspva'] })).status).toBe(200); expect(store['admin_settings/menus'].disabled).toEqual(['/smspva', '/proxnum']); expect(audits).toEqual(['menus.update']);
    expect((await put({ disabled: ['/support'] })).status).toBe(400); expect((await put({ disabled: ['/x'] })).status).toBe(400); expect((await put({})).status).toBe(400); expect(store['admin_settings/menus'].disabled).toEqual(['/smspva', '/proxnum']);
    const g = await (await GET(new Request('https://x'))).json(); expect(g.disabled).toEqual(['/smspva', '/proxnum']); expect(g.groups.flatMap((x: any) => x.items).find((i: any) => i.href === '/support').locked).toBe(true);
  });
});
