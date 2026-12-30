import { fail } from '@/lib/auth';
import { webhook } from '@/lib/exchange/transak';
// Notification signée : la signature est vérifiée avant toute lecture du contenu.
export async function POST(req: Request) {
  try { const raw = await req.text(); if (raw.length > 100_000) return new Response('too large', { status: 413 });
    const data = (() => { try { return String(JSON.parse(raw)?.data ?? ''); } catch { return ''; } })();
    await webhook(data);
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
