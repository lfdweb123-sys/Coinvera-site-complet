'use client';
import { useState } from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
export const Badge = ({ s }: { s: string }) => {
  const k = ['confirmed', 'completed', 'active', 'Resolved', 'Closed', 'live'].includes(s) ? 'ok' : ['failed', 'rejected', 'expired', 'revoked', 'suspended'].includes(s) ? 'bad' : ['needs_review', 'pending_admin', 'New', 'pending', 'queued'].includes(s) ? 'warn' : ['processing', 'broadcasted', 'Open', 'In Progress', 'test'].includes(s) ? 'info' : '';
  return <span className={'badge ' + k}>{({ pending_admin: 'À valider' } as Record<string, string>)[s] ?? s}</span>;
};
export const Stat = ({ label, value, icon: I }: { label: string; value: React.ReactNode; icon?: any }) => <div className="card stat">{I && <div className="ic"><I size={22} /></div>}<div><small>{label}</small><b>{value}</b></div></div>;
export const Empty = ({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) => <div className="empty"><div className="ic"><Inbox size={22} /></div><b>{title}</b><div>{hint}</div>{children && <div style={{ marginTop: 16 }}>{children}</div>}</div>;
/** Bouton d'action rond : icône seule, petit texte en minuscules dessous. Plusieurs boutons se placent sur une seule ligne horizontale (mobile, tablette, ordinateur). */
export function RoundAction({ icon: Icon, label, href, onClick, primary, disabled }: { icon: LucideIcon; label: string; href?: string; onClick?: () => void; primary?: boolean; disabled?: boolean }) {
  const body = <><span className={`rb-c${primary ? ' p' : ''}`}><Icon size={20} aria-hidden /></span><span className="rb-t">{label}</span></>;
  return href ? <Link href={href} className="rb" aria-label={label}>{body}</Link> : <button type="button" className="rb" aria-label={label} onClick={onClick} disabled={disabled}>{body}</button>;
}
export const PageHead = ({ title, sub, children, actions }: { title: string; sub?: string; children?: React.ReactNode; actions?: 'start' | 'end' | 'between' }) => <div className="phead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className={(Array.isArray(children) || (children as any)?.type === RoundAction ? 'rbs' : '') + (actions ? ' rbs-' + actions : '') || undefined} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{children}</div></div>;
export function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button className="btn sm" onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copié' : 'Copier'}</button>;
}
export const usd = (s?: string | number | null) => s == null || s === '' || isNaN(Number(s)) ? '—' : Number(s).toLocaleString('fr-FR', { style: 'currency', currency: 'USD' });
export const day = (s?: string) => s ? new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
