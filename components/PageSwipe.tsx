'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
// Balayage horizontal pour passer d'une page du menu à l'autre (écrans tactiles). Ordre = celui du menu.
// Glisser de gauche à droite : page suivante ; de droite à gauche : page précédente (inverser avec NEXT_ON_RIGHT_SWIPE).
const NEXT_ON_RIGHT_SWIPE = true;
const SKIP = 'input,textarea,select,table,canvas,video,iframe,[role=dialog],[role=slider],[contenteditable=true],[data-noswipe],.modal,.mdl,.es-chips,.tabs,.swp';
function scrollsX(el: Element | null) { for (let n = el as HTMLElement | null; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if ((o === 'auto' || o === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true; } return false; }
export default function PageSwipe({ hrefs, path }: { hrefs: string[]; path: string }) {
  const r = useRouter();
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: coarse)').matches) return;
    let i = -1; hrefs.forEach((h, k) => { if ((path === h || path.startsWith(h + '/')) && (i < 0 || h.length > hrefs[i].length)) i = k; }); if (i < 0) return;   // correspondance la plus précise (« /dashboard » correspond à toutes les pages)
    let s: { x: number; y: number; t: number } | null = null;
    const down = (e: TouchEvent) => { s = null; if (e.touches.length !== 1) return; const t = e.touches[0], tg = e.target as Element;
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;                       // bords de l'écran : gestes du système
      if (tg.closest(SKIP) || scrollsX(tg) || document.querySelector('[role=dialog],.modal,.mdl')) return;
      if (String(window.getSelection?.() ?? '')) return; s = { x: t.clientX, y: t.clientY, t: Date.now() }; };
    const up = (e: TouchEvent) => { if (!s) return; const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, dt = Date.now() - s.t; s = null;
      if (Math.abs(dx) < 90 || Math.abs(dx) < Math.abs(dy) * 2 || dt > 700) return;
      const next = (dx > 0) === NEXT_ON_RIGHT_SWIPE, to = hrefs[i + (next ? 1 : -1)]; if (to) r.push(to); };
    document.addEventListener('touchstart', down, { passive: true }); document.addEventListener('touchend', up, { passive: true });
    return () => { document.removeEventListener('touchstart', down); document.removeEventListener('touchend', up); };
  }, [hrefs, path, r]);
  return null;
}
