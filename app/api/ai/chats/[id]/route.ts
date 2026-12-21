import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { dropExchange, findMsg, type HMsg } from '@/lib/ai/history';
import { fail, HttpError, requireUser } from '@/lib/auth';
async function own(req: Request, params: Promise<{ id: string }>) {
  const u = await requireUser(req); const { id } = await params; if (!/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpError(404, 'not_found');
  const ref = db.doc(`ai_chats/${id}`); const s = await ref.get(); if (!s.exists || s.data()!.uid !== u.uid) throw new HttpError(404, 'not_found'); return { ref, d: s.data()! };
}
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const { d } = await own(req, params); return Response.json({ id: (await params).id, title: d.title, messages: d.messages ?? [] }); } catch (e) { return fail(e); }
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const { ref } = await own(req, params); await ref.delete(); return Response.json({ ok: true }); } catch (e) { return fail(e); }
}
const Edit = z.object({ action: z.enum(['delete', 'like', 'unlike']), text: z.string().max(20000), nth: z.number().int().min(0).max(100) });
// Supprimer un message (avec sa réponse) ou aimer une réponse de l'assistant : uniquement dans ses propres conversations.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { ref, d } = await own(req, params); const b = Edit.parse(await req.json()); const list: HMsg[] = d.messages ?? [];
    const i = findMsg(list, b.action === 'delete' ? 'u' : 'a', b.text, b.nth); if (i < 0) throw new HttpError(404, 'not_found');
    const messages = b.action === 'delete' ? dropExchange(list, i) : list.map((m, k) => (k === i ? { ...m, like: b.action === 'like' } : m));
    if (!messages.length) { await ref.delete(); return Response.json({ ok: true, empty: true }); }
    await ref.set({ messages, updatedAt: Date.now() }, { merge: true }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
