import { HUMAN_COOKIE, HUMAN_TTL, gateEnabled, signHuman } from '@/lib/human';
import { verifyTurnstile } from '@/lib/turnstile';
// Valide le jeton Cloudflare Turnstile côté serveur, puis pose le cookie signé qui dispense de nouveau défi.
export async function POST(req: Request) {
  if (!gateEnabled()) return Response.json({ ok: true });
  let token = ''; try { const b = await req.json(); token = typeof b?.token === 'string' ? b.token : ''; } catch { /* corps invalide */ }
  if (!token || token.length > 2048) return Response.json({ error: 'human_failed' }, { status: 400 });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(); let ok = false;
  try { ok = await verifyTurnstile(token, ip); } catch { return Response.json({ error: 'human_unavailable' }, { status: 503 }); }
  if (!ok) return Response.json({ error: 'human_failed' }, { status: 400 });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': `${HUMAN_COOKIE}=${await signHuman()}; Path=/; Max-Age=${HUMAN_TTL}; HttpOnly; SameSite=Lax${secure}` } });
}
