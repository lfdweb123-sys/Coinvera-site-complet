'use client';
import { useState } from 'react';
import Turnstile from '@/components/Turnstile';
// Vérification anti-robot (Cloudflare Turnstile) de la caisse. Sans clé configurée : rien n'est affiché et rien n'est bloqué.
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
/** Un jeton ne sert qu'une fois : `reset` redemande le défi après chaque tentative. `wait` = le bouton doit rester désactivé. */
export function useRobot() {
  const [token, setToken] = useState(''), [n, setN] = useState(0);
  return { token, n, setToken, wait: !!SITE_KEY && !token, reset: () => { setToken(''); setN(x => x + 1); } };
}
export function RobotCheck({ bot, onError }: { bot: ReturnType<typeof useRobot>; onError: (m: string) => void }) {
  return SITE_KEY ? <Turnstile siteKey={SITE_KEY} onToken={bot.setToken} resetKey={bot.n} onError={() => onError('Impossible de charger la vérification anti-robot. Rechargez la page ou désactivez votre bloqueur de contenu.')} /> : null;
}
/** Contrôle côté serveur du jeton avant toute tentative de connexion ou d'inscription. */
export async function checkRobot(token: string) {
  if (!SITE_KEY) return;
  const r = await fetch('/api/auth/captcha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'captcha_invalid');
}
