'use client';
import { useEffect, useRef } from 'react';
// Widget Cloudflare Turnstile réutilisable. Le script est inséré par un script de confiance (autorisé par la politique de sécurité, strict-dynamic) et chargé une seule fois.
// onToken(jeton) à la réussite, onToken('') si le jeton expire ou échoue ; resetKey : incrémentez-le pour redemander un jeton (un jeton ne sert qu'une fois).
export default function Turnstile({ siteKey, onToken, onError, resetKey = 0 }: { siteKey: string; onToken: (t: string) => void; onError?: () => void; resetKey?: number }) {
  const box = useRef<HTMLDivElement>(null), wid = useRef(''), cb = useRef(onToken), er = useRef(onError); cb.current = onToken; er.current = onError;
  useEffect(() => {
    const w = window as any; let dead = false;
    const draw = () => { if (dead || !box.current || !w.turnstile || wid.current) return; wid.current = w.turnstile.render(box.current, { sitekey: siteKey, language: 'fr', theme: 'auto', callback: (t: string) => cb.current(t), 'expired-callback': () => cb.current(''), 'error-callback': () => { cb.current(''); er.current?.(); } }); };
    if (w.turnstile) draw();
    else {
      (w.__tsq ||= []).push(draw);
      if (!document.getElementById('cf-turnstile-api')) {
        w.onTurnstileReady = () => { const q: (() => void)[] = w.__tsq ?? []; w.__tsq = []; q.forEach(f => f()); };
        const s = document.createElement('script'); s.id = 'cf-turnstile-api'; s.async = true; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileReady'; s.onerror = () => er.current?.(); document.head.appendChild(s);
      }
    }
    return () => { dead = true; if (wid.current) { w.turnstile?.remove(wid.current); wid.current = ''; } };
  }, [siteKey]);
  useEffect(() => { const w = window as any; if (resetKey && wid.current) w.turnstile?.reset(wid.current); }, [resetKey]);
  return <div ref={box} style={{ minHeight: 65 }} />;
}
