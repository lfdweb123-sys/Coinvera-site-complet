// Cloudflare Turnstile : configuration et vérification côté serveur d'un jeton (à usage unique, lié à une soumission).
export class TurnstileUnavailable extends Error {}
export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
export const turnstileConfigured = () => !!process.env.TURNSTILE_SECRET_KEY && !!turnstileSiteKey();
export async function verifyTurnstile(token: string, ip?: string | null): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY ?? '', response: token }); if (ip && ip !== 'unknown') form.set('remoteip', ip);
  try { const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000), cache: 'no-store' }); return !!(await r.json()).success; }
  catch { throw new TurnstileUnavailable(); }   // Cloudflare injoignable : on ne laisse pas passer, on demande de réessayer
}
