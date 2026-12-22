'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
type Ask = { title: string; message: string; ok: string };
/** Fenêtre de confirmation de la caisse (remplace les alertes du navigateur) : `node` se place dans la page, `ask` répond vrai ou faux. */
export function useAsk() {
  const [o, setO] = useState<(Ask & { res: (v: boolean) => void }) | null>(null);
  const ask = useCallback((a: Ask) => new Promise<boolean>(res => setO({ ...a, res })), []);
  const close = useCallback((v: boolean) => setO(cur => { cur?.res(v); return null; }), []);
  useEffect(() => {
    if (!o) return; const before = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false); }; document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = scroll; before?.focus?.(); };
  }, [o, close]);
  const node = o && <div className="cx-ask" onMouseDown={e => e.target === e.currentTarget && close(false)}><div role="alertdialog" aria-modal="true" aria-labelledby="cx-ask-t" aria-describedby="cx-ask-m">
    <span className="ic" aria-hidden="true"><AlertTriangle size={24} /></span><h3 id="cx-ask-t">{o.title}</h3><p id="cx-ask-m">{o.message}</p>
    <div className="bt"><button type="button" className="cx-btn" onClick={() => close(false)} autoFocus>Retour</button><button type="button" className="cx-btn danger" onClick={() => close(true)}>{o.ok}</button></div></div></div>;
  return { node, ask };
}
