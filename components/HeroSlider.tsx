'use client';
import { useEffect, useRef, useState } from 'react';
import { Bitcoin, Check, CreditCard, Landmark, Smartphone } from 'lucide-react';
import CardArt from '@/components/CardArt';
import { MastercardLogo, VisaLogo } from '@/components/Logos';
// Illustration du hero : deux visuels qui défilent (cartes virtuelles en cercle, puis moyens de paiement en cercle). Peu de texte, adaptés au mobile (mise à l'échelle), pause au survol/focus, sans animation si l'utilisateur la réduit.
const SIZE = 440, GAP = 6500;
const CARDS: [string, string][] = [['Virtuelle', '4821'], ['Sans contact', '9034'], ['Platinum', '7716'], ['Virtuelle', '2058'], ['Sans contact', '5593']];
const PAY = [<VisaLogo key="v" />, <MastercardLogo key="m" />, <Smartphone key="s" size={30} aria-label="Mobile Money" />, <span key="u" className="hs-usdt" aria-label="USDT">₮</span>, <Landmark key="l" size={28} aria-label="Virement" />];
function Ring({ items, r, kind }: { items: React.ReactNode[]; r: number; kind: 'cards' | 'pay' }) {
  return <div className={'hs-ring hs-' + kind}>{[r + 70, r, r - 70].map(d => <i key={d} className="hs-circ" style={{ width: d * 2, height: d * 2 }} aria-hidden />)}
    <div className="hs-orbit">{items.map((it, i) => { const a = (360 / items.length) * i - 90; return <div key={i} className="hs-pos" style={{ transform: `rotate(${a}deg) translateX(${r}px) rotate(${-a}deg)` }}><div className="hs-up">{it}</div></div>; })}</div></div>;
}
export default function HeroSlider({ index: i, onIndex: setI }: { index: number; onIndex: (n: number | ((p: number) => number)) => void }) {
  const [hold, setHold] = useState(false), [s, setS] = useState(1), [calm, setCalm] = useState(false);
  const box = useRef<HTMLDivElement>(null), x0 = useRef<number | null>(null);
  useEffect(() => { const q = window.matchMedia('(prefers-reduced-motion: reduce)'); setCalm(q.matches); const f = () => setCalm(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setS(Math.min(1, el.clientWidth / (SIZE + 48)))); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { if (hold || calm) return; const t = setInterval(() => setI(n => (n + 1) % 2), GAP); return () => clearInterval(t); }, [hold, calm, i]);
  return <div className={'hs' + (calm ? ' calm' : '')} ref={box} role="group" aria-roledescription="carrousel" aria-label="Illustrations : cartes virtuelles et paiements" style={{ height: SIZE * s }}
    onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}
    onTouchStart={e => { x0.current = e.touches[0].clientX; }} onTouchEnd={e => { if (x0.current == null) return; const d = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(d) > 40) setI(n => (n + (d < 0 ? 1 : 3)) % 2); }}>
    <div className="hs-stage" style={{ width: SIZE, height: SIZE, transform: `translateX(-50%) scale(${s})` }}>
      <div className={'hs-slide' + (i === 0 ? ' on' : '')} aria-hidden={i !== 0} {...(i !== 0 ? { inert: true } : {})}>
        <Ring kind="cards" r={172} items={CARDS.map(([n, l], k) => <div key={k} className="hs-card"><CardArt name={n} last4={l} /></div>)} />
        <div className="hs-core"><CreditCard size={34} aria-hidden /><b>Cartes virtuelles</b></div></div>
      <div className={'hs-slide' + (i === 1 ? ' on' : '')} aria-hidden={i !== 1} {...(i !== 1 ? { inert: true } : {})}>
        <Ring kind="pay" r={168} items={PAY.map((p, k) => <div key={k} className="hs-chip" role="img" aria-label={['Visa', 'Mastercard', 'Mobile Money', 'USDT', 'Virement bancaire'][k]}>{p}</div>)} />
        <div className="hs-core ok"><span className="hs-tick"><Check size={30} aria-hidden /></span><b>49,00 $</b><small>Paiement confirmé</small></div></div>
    </div>
    <div className="hs-dots">{[0, 1].map(k => <button key={k} type="button" className={i === k ? 'on' : ''} aria-label={k ? 'Voir les moyens de paiement' : 'Voir les cartes virtuelles'} aria-current={i === k} onClick={() => setI(k)} />)}</div>
  </div>;
}
