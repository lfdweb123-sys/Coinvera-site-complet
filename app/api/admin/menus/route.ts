import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { DISABLEABLE_MENUS, disabledMenus, LOCKED_MENUS, USER_GROUPS } from '@/lib/menus';
// Menus de la barre latérale des utilisateurs que l'administrateur peut masquer (page « Menus utilisateur »). Vue d'ensemble, Paramètres et Support restent toujours disponibles.
export async function GET(req: Request) {
  try { await requireAdmin(req); return Response.json({ groups: USER_GROUPS.map(g => ({ title: g.title, items: g.items.map(([href, label]) => ({ href, label, locked: LOCKED_MENUS.includes(href) })) })), disabled: await disabledMenus() }); } catch (e) { return fail(e); }
}
export async function PUT(req: Request) {
  try {
    const a = await requireAdmin(req); const b = z.object({ disabled: z.array(z.string()).max(50) }).parse(await req.json());
    if (b.disabled.some(h => !DISABLEABLE_MENUS.includes(h))) return Response.json({ error: 'invalid_request' }, { status: 400 });
    const before = await disabledMenus(), after = [...new Set(b.disabled)];
    await db.doc('admin_settings/menus').set({ disabled: after, updatedAt: Date.now() });
    await audit(a.uid, 'menus.update', { before, after });
    return Response.json({ ok: true, disabled: after });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
