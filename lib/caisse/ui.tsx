'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useId, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { setTheme, type ThemeChoice } from '@/lib/theme';
// Chemins : sur caisse.coinvera.me les pages sont à la racine (/app), sur le site principal elles sont sous /caisse (/caisse/app). La base vient du serveur (même rendu des deux côtés).
const Base = createContext('/caisse');
export const BaseProvider = ({ base, children }: { base: string; children: React.ReactNode }) => <Base.Provider value={base}>{children}</Base.Provider>;
export const useBase = () => useContext(Base);
export function CLink({ to, children, ...r }: { to: string } & Omit<React.ComponentProps<typeof Link>, 'href'>) { const b = useBase(); return <Link href={b + to} {...r}>{children}</Link>; }
export const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
export const money = (n: number, label: string) => `${fmt(n)} ${label}`;
export const dateFr = (t?: number | null) => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const timeFr = (t?: number | null) => t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const digits = (s?: string | null) => String(s ?? '').replace(/\D/g, '');
/** Lien WhatsApp prêt à envoyer (gratuit : s'ouvre dans l'application WhatsApp du marchand). */
export const waLink = (phone: string | null | undefined, text: string) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`;
/** Marque : un « C » ouvert avec une pièce, sur un dégradé émeraude. */
export function LogoMark({ size = 36 }: { size?: number }) {
  const g = 'cxg' + useId().replace(/[^\w-]/g, ''); // identifiant propre à chaque logo : un logo masqué ne doit pas effacer le dégradé des autres
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id={g} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse"><stop stopColor="#22D8A0" /><stop offset="1" stopColor="#06774F" /></linearGradient></defs><rect width="40" height="40" rx="11.5" fill={`url(#${g})`} /><path d="M26.6 13.6a9.4 9.4 0 1 0 0 12.8" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" fill="none" /><circle cx="27.6" cy="20" r="2.9" fill="#fff" /></svg>;
}
export function Logo({ small, mark }: { small?: boolean; mark?: boolean }) { return <span className="cx-logo"><LogoMark size={small ? 32 : 38} />{!mark && <span className="w"><b>La caisse</b>{!small && <small>par Coinvera</small>}</span>}</span>; }
export function ThemeSwitch() {
  const [c, setC] = useState<ThemeChoice>('system');
  useEffect(() => { try { const m = document.cookie.match(/(?:^|; )cv_theme=(light|dark|system)/); setC((m?.[1] ?? localStorage.getItem('cv_theme') ?? 'system') as ThemeChoice); } catch { /* sans stockage */ } }, []);
  const pick = (v: ThemeChoice) => { setC(v); setTheme(v); };
  const B = ({ v, I, l }: { v: ThemeChoice; I: any; l: string }) => <button type="button" className={c === v ? 'on' : ''} onClick={() => pick(v)} aria-label={l} aria-pressed={c === v} title={l}><I size={17} /></button>;
  return <div className="cx-theme" role="group" aria-label="Thème"><B v="light" I={Sun} l="Clair" /><B v="system" I={Monitor} l="Système" /><B v="dark" I={Moon} l="Sombre" /></div>;
}
export function useToast() { const [t, setT] = useState(''); const show = useCallback((m: string) => { setT(m); setTimeout(() => setT(''), 2600); }, []); return { node: t ? <div className="cx-toast" role="status">{t}</div> : null, show }; }
export async function copy(text: string) { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } }
export const initial = (n?: string | null) => (String(n ?? '?').trim().match(/\p{L}|\d/u)?.[0] ?? '?').toUpperCase();
