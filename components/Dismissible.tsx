'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
// Encadré que l'utilisateur peut fermer ; le choix est mémorisé (navigateur) : session entière ou nombre de jours donné. Sans stockage, il reste affiché.
export default function Dismissible({ id, days, children }: { id: string; days?: number; children: ReactNode }) {
  const [hidden, setHidden] = useState(true), key = 'dismiss:' + id;   // masqué le temps de lire le choix, pour éviter un clignotement
  useEffect(() => {
    try { const raw = (days ? localStorage : sessionStorage).getItem(key); setHidden(!!raw && (!days || Date.now() - Number(raw) < days * 86_400_000)); } catch { setHidden(false); }
  }, [key, days]);
  if (hidden) return null;
  const close = () => { try { (days ? localStorage : sessionStorage).setItem(key, String(Date.now())); } catch { /* stockage indisponible */ } setHidden(true); };
  return <div className="dismissible">{children}<button type="button" className="dismiss-x" aria-label="Fermer ce message" onClick={close}><X size={16} aria-hidden /></button></div>;
}
