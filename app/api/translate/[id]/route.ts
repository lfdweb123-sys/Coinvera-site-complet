import { fail, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { db } from '@/lib/firebase-admin';
import { load, stop, view } from '@/lib/calls/sessions';
import { signLeg } from '@/lib/calls/token';
const noStore = { headers: { 'Cache-Control': 'no-store' } };
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`trg_${u.uid}`, 90, 60); const s = await load(u.uid, (await ctx.params).id), v = view(s, u.uid);
    const lines = v.history ? (await db.collection('translate_history').where('sessionId', '==', s.id).get()).docs.map(d => d.data()).sort((a, b) => a.atMs - b.atMs).map(d => ({ mine: d.leg === v.leg, text: d.text })) : [];
    const token = s.mode === 'app' && ['waiting', 'active'].includes(s.status) ? signLeg(s.id, v.leg as 'a' | 'b') : '';
    return Response.json({ session: v, token, lines }, noStore);
  } catch (e) { return fail(e); }
}
/** Terminer l'appel. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`trs_${u.uid}`, 30, 600); return Response.json(await stop(u.uid, (await ctx.params).id), noStore); }
  catch (e) { return fail(e); }
}
/** Effacer le texte conservé d'un appel. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { const u = await requireUser(req); await rateLimit(`trd_${u.uid}`, 20, 600); const s = await load(u.uid, (await ctx.params).id);
    for (const d of (await db.collection('translate_history').where('sessionId', '==', s.id).get()).docs) await d.ref.delete();
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
