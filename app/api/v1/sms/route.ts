import { z } from 'zod';
import { fail, HttpError } from '@/lib/auth';
import { verifyApiRequest } from '@/lib/apikey';
import { db } from '@/lib/firebase-admin';
import { sendMessage } from '@/lib/comms/sms';
// API développeur SMS (mêmes en-têtes signés que le reste de l'API v1). Clés de production uniquement : un envoi est réel et facturé.
const Body = z.object({ to: z.string().min(6).max(24), body: z.string().min(1).max(1600), from: z.string().max(20).optional(), requestId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), mediaUrl: z.string().url().max(1000).startsWith('https://').optional(), sendAt: z.number().int().positive().optional() });
export async function POST(req: Request) {
  try { const raw = await req.text(); const k = await verifyApiRequest(req, raw); if (k.mode !== 'live') throw new HttpError(403, 'live_key_required');
    const r = await sendMessage(k.merchantId, 'sms', Body.parse(JSON.parse(raw)));
    return Response.json({ id: r.id, status: r.status, priceUsd: r.priceUnits / 1e6 }, { status: 201 });
  } catch (e) { return e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function GET(req: Request) {
  try { const k = await verifyApiRequest(req, ''); const dir = new URL(req.url).searchParams.get('direction');
    const s = await db.collection('comms_messages').where('merchantId', '==', k.merchantId).get();
    const items = s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(m => m.channel === 'sms' && (dir === 'in' || dir === 'out' ? m.dir === dir : true)).sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 100)
      .map(m => ({ id: m.id, direction: m.dir, from: m.from, to: m.to, body: m.body, status: m.status, createdAt: m.createdAtMs }));
    return Response.json({ items });
  } catch (e) { return fail(e); }
}
