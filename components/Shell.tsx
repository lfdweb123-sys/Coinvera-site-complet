'use client';
import CoinveraAI from '@/components/CoinveraAI';
import Link from 'next/link';
import { loginUrl } from '@/lib/return-to';
import ThemeSwitch from '@/components/ThemeSwitch';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { ArrowLeftRight, BadgeCheck, Bell, CreditCard, FileBarChart, HelpCircle, KeyRound, LayoutDashboard, LifeBuoy, Link2, LogOut, Menu, PanelLeft, ScrollText, Settings, ShieldCheck, Store, Tag, Users, Wallet, Webhook, ChevronDown, Lock, Landmark, UserCog, Calculator, Ellipsis, Coins, Trash2, Smartphone, Cpu, Send, Globe, Mail } from 'lucide-react';
import { api, auth, isAuthFailure, logout, msg, usePending } from '@/lib/client';
import { LogoMark } from '@/components/Illustrations';
import SwipeRow from '@/components/SwipeRow';
import { PageLoader } from '@/components/Loader';
import AuthShell from '@/components/AuthShell';
import IdleLogout from '@/components/IdleLogout';
import PushPrompt from '@/components/PushPrompt';
import AppLock from '@/components/AppLock';
import OtpInput from '@/components/OtpInput';
import SidebarGuide from '@/components/SidebarGuide';
import PageSwipe from '@/components/PageSwipe';
import { HELP } from '@/lib/site';
const ICONS: Record<string, any> = { dash: LayoutDashboard, tx: ArrowLeftRight, pay: CreditCard, link: Link2, wd: Landmark, bal: Wallet, key: KeyRound, shop: Store, hook: Webhook, rep: FileBarChart, help: LifeBuoy, set: UserCog, users: Users, shield: ShieldCheck, log: ScrollText, bell: Bell, tag: Tag, badge: BadgeCheck, coin: Coins, phone: Smartphone, esim: Cpu, caisse: Calculator, send: Send, globe: Globe, mail: Mail };
export type NavItem = { href: string; label: string; icon: string; superOnly?: boolean; external?: boolean };
export type NavGroup = { title: string; items: NavItem[] };
export default function Shell({ groups, admin, quick, children }: { groups: NavGroup[]; admin?: boolean; quick: string[]; children: React.ReactNode }) {
  const path = usePathname(), r = useRouter(); const pending = usePending();
  const [u, setU] = useState<User | null>(null), [me, setMe] = useState<any>(null), [col, setCol] = useState(false), [mob, setMob] = useState(false), [menu, setMenu] = useState(false), [bell, setBell] = useState(false), [notes, setNotes] = useState<any[]>([]), [settled, setSettled] = useState(''), [bootErr, setBootErr] = useState(false), [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<Record<string, boolean>>({}), [mc, setMc] = useState(''), [mErr, setMErr] = useState(''), [mBusy, setMBusy] = useState(false);
  const refMenu = useRef<HTMLDivElement>(null), refBell = useRef<HTMLDivElement>(null);
  useEffect(() => onAuthStateChanged(auth, async x => {
    if (!x) { r.replace(loginUrl()); return; }
    if (!x.emailVerified) { r.replace('/verify-email'); return; }
    if (admin && (await x.getIdTokenResult()).claims.role !== 'admin') { r.replace('/dashboard'); return; }
    const load = () => api('/api/me');
    try { let m; try { m = await load(); } catch (e) { if (!isAuthFailure(e) || (e as any)?.message === 'account_disabled') throw e; await x.getIdToken(true).catch(() => {}); m = await load(); }   // jeton refusé : on le renouvelle et on réessaie UNE fois avant de conclure que la session est finie
      if (!admin && m.admin) { r.replace('/admin'); return; } if (!m.locked) { try { sessionStorage.removeItem('cv_locked'); } catch {} } setMe(m); setU(x); } catch (e) { if (isAuthFailure(e)) { await logout(); r.replace(loginUrl()); } else setBootErr(true); }
  }), [admin, r, attempt]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem('cv_menu') || '{}'); if (v && typeof v === 'object') setOpened(v); } catch { /* sans stockage */ } }, []);   // choix de l'utilisateur (menus fermés) conservé ; par défaut tout est ouvert
  // renseigne data-label sur chaque cellule d'après son en-tête : les tableaux deviennent des cartes lisibles sur mobile
  useEffect(() => { if (!admin) return; const fill = () => document.querySelectorAll('table.tbl').forEach(t => { const h = Array.from(t.querySelectorAll('thead th')).map(x => (x.textContent || '').trim()); t.querySelectorAll('tbody tr').forEach(tr => Array.from(tr.children).forEach((td, i) => { if (!td.hasAttribute('data-label') && h[i] !== undefined) td.setAttribute('data-label', h[i]); })); }); fill(); const mo = new MutationObserver(fill); mo.observe(document.body, { childList: true, subtree: true }); return () => mo.disconnect(); }, [admin]);
  useEffect(() => { if (admin && me && !me.twoFactor && path !== '/admin/security') r.replace('/admin/security'); }, [admin, me, path, r]);   // 2FA obligatoire pour les administrateurs
  useEffect(() => { if (me && (!me.twoFactor || me.mfa)) api('/api/notifications').then(d => setNotes(d.items)).catch(() => {}); }, [me]);
  // code de vérification d'une carte : la cloche se met à jour et s'ouvre dès son arrivée (contrôle léger toutes les 10 s, onglet visible seulement)
  const codeSeen = useRef<number | null>(null);
  useEffect(() => { if (admin || !me || (me.twoFactor && !me.mfa)) return; let off = false;
    const check = async () => { if (document.visibilityState !== 'visible') return; try { const { codeAt } = await api('/api/notifications?ping=1'); if (off) return; const before = codeSeen.current; codeSeen.current = codeAt;
      if (before !== null && codeAt > before) { const d = await api('/api/notifications'); if (!off) { setNotes(d.items); setMenu(false); setBell(true); } } } catch { /* prochain passage */ } };
    check(); const t = setInterval(check, 10_000); document.addEventListener('visibilitychange', check);
    return () => { off = true; clearInterval(t); document.removeEventListener('visibilitychange', check); }; }, [admin, me]);
  useEffect(() => { setMob(false); setMenu(false); setBell(false); setSettled(path); }, [path]);
  // ferme les fenetres flottantes au clic dans le vide ou avec Echap
  useEffect(() => { const down = (e: MouseEvent | TouchEvent) => { const t = e.target as Node; if (menu && !refMenu.current?.contains(t)) setMenu(false); if (bell && !refBell.current?.contains(t)) setBell(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); setBell(false); } };
    document.addEventListener('mousedown', down); document.addEventListener('touchstart', down); document.addEventListener('keydown', key); return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); document.removeEventListener('keydown', key); }; }, [menu, bell]);
  const expire = useCallback(async () => { try { sessionStorage.setItem('cv_expired', '1'); } catch {} await logout(); r.replace(loginUrl()); }, [r]);
  // suppression d'une notification (balayage mobile ou bouton) ou de toutes : retirée tout de suite de l'écran, puis supprimée côté serveur
  const dropNotes = (ids: string[]) => { const keep = notes; setNotes(n => n.filter(x => !ids.includes(x.id))); api('/api/records', { method: 'DELETE', body: JSON.stringify({ c: 'notifications', ids: ids.slice(0, 500) }) }).catch(() => setNotes(keep)); };
  if (bootErr && !me) return <AuthShell title="Service momentanément indisponible" sub="Impossible de charger votre compte pour le moment. Votre session est conservée."><button className="btn" onClick={() => { setBootErr(false); setAttempt(n => n + 1); }}>Réessayer</button><p className="mut" style={{ marginTop: 18 }}><a href="#" onClick={async e => { e.preventDefault(); await logout(); r.replace('/login'); }}>Se déconnecter</a></p></AuthShell>;
  if (!u || !me) return <PageLoader full />;
  if (me.locked) return <AuthShell title="Compte verrouillé" sub="Pour votre sécurité, votre compte a été verrouillé automatiquement après une activité inhabituelle. Plus aucune action n’est possible dans votre tableau de bord.">
    <div className="card" style={{ padding: 18, marginBottom: 16 }}><p style={{ marginTop: 0 }}><b>Comment le débloquer ?</b></p><p className="mut" style={{ margin: 0, lineHeight: 1.6 }}>Appelez le support et expliquez <b>exactement ce que vous faisiez</b> au moment du verrouillage. Sans cet appel, votre compte reste bloqué définitivement.</p>
      {me.support?.phone && <p style={{ margin: '14px 0 0' }}>Téléphone : <a href={'tel:' + String(me.support.phone).replace(/[^+\d]/g, '')}><b>{me.support.phone}</b></a></p>}
      {me.support?.email && <p style={{ margin: '6px 0 0' }}>E-mail : <a href={'mailto:' + me.support.email}>{me.support.email}</a></p>}</div>
    <button className="btn" onClick={async () => { await logout(); r.replace('/login'); }}>Se déconnecter</button></AuthShell>;
  if (me.twoFactor && !me.mfa) return <AuthShell title="Vérification en deux étapes" sub="Saisissez le code à 6 chiffres affiché par votre application d’authentification.">
    <OtpInput value={mc} onChange={setMc} invalid={!!mErr} disabled={mBusy} onComplete={async c => { setMBusy(true); setMErr(''); try { await api('/api/2fa/verify', { method: 'POST', body: JSON.stringify({ code: c }) }); setMe({ ...me, mfa: true }); } catch (e) { setMErr(msg(e)); setMc(''); } setMBusy(false); }} />
    {mErr && <div className="err" role="alert" style={{ marginTop: 12 }}>{mErr}</div>}<p className="mut" style={{ marginTop: 18 }}><a href="#" onClick={async e => { e.preventDefault(); await logout(); r.replace('/login'); }}>Se déconnecter</a></p></AuthShell>;
  const off: string[] = admin ? [] : (me.disabledMenus ?? []).map((h: string) => '/dashboard' + h);   // menus désactivés par l'administrateur
  groups = groups.map(g => ({ ...g, items: g.items.filter(n => (!n.superOnly || me.superAdmin) && !off.includes(n.external ? '/dashboard/caisse' : n.href)) })).filter(g => g.items.length);   // « La caisse » est le seul lien externe
  const all = groups.flatMap(g => g.items);
  const name = u.displayName || u.email || ''; const root = admin ? '/admin' : '/dashboard'; const on = (h: string) => h === root ? path === h : path.startsWith(h);
  const out = async () => { await logout(); r.replace('/login'); };
  return <div className={'app notranslate' + ' dash' + (admin ? ' adm' : '')} translate="no"><IdleLogout onExpire={expire} /><AppLock />
    <div className={'scrim' + (mob ? ' on' : '')} onClick={() => setMob(false)} />
    {!admin && <SidebarGuide items={all} uid={u.uid} />}
    <nav className={'side' + (col ? ' col' : '') + (mob ? ' mob' : '')} aria-label="Navigation principale">
      <Link href="/" className="logo"><LogoMark s={32} /><span>{admin ? 'Coinvera Admin' : 'Coinvera'}</span></Link>
      <div className="scroll">{groups.map((g, gi) => { const isOpen = opened[g.title] !== false, has = g.items.some(n => on(n.href)), id = 'grp-' + gi; return <div key={g.title} className="gw"><button type="button" className={'gh' + (has ? ' has' : '') + (isOpen ? ' open' : '')} aria-expanded={isOpen} aria-controls={id} onClick={() => setOpened(o => { const n = { ...o, [g.title]: !isOpen }; try { localStorage.setItem('cv_menu', JSON.stringify(n)); } catch { /* sans stockage */ } return n; })}><span>{g.title}</span><ChevronDown size={15} /></button>
        <div id={id} className={'gi' + (isOpen ? '' : ' shut')}>{g.items.map(n => { const I = ICONS[n.icon] ?? LayoutDashboard; if (n.external) return <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className="it" title={n.label + ' (nouvel onglet)'} onClick={() => setMob(false)}><I size={19} /><span className="t">{n.label}</span></a>;
          return <Link key={n.href} href={n.href} className={'it' + (on(n.href) ? ' on' : '')} title={n.label} aria-current={on(n.href) ? 'page' : undefined}><I size={19} /><span className="t">{n.label}</span></Link>; })}</div></div>; })}</div>
      <div className="bot"><button onClick={out} title="Déconnexion"><LogOut size={18} /><span className="t">Déconnexion</span></button><p>© {new Date().getFullYear()} Coinvera LLC</p></div>
    </nav>
    <div className={'main' + (col ? ' col' : '')}>
      <header className="top">
        <div style={{ display: 'flex', gap: 8 }}><button className="btn sm burger-d" aria-label="Ouvrir le menu" onClick={() => setMob(true)}><Menu size={18} /></button><button className="btn sm hide-m" aria-label={col ? 'Ouvrir la barre latérale' : 'Fermer la barre latérale'} aria-expanded={!col} onClick={() => setCol(!col)}><PanelLeft size={18} /></button></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {!admin && <CoinveraAI />}
          <a className="btn sm" href={HELP} target="_blank" rel="noreferrer" aria-label="Centre d’aide" title="Centre d’aide"><HelpCircle size={18} /></a>
          <div ref={refBell} style={{ position: 'relative' }}><button className="btn sm" aria-label="Notifications" aria-expanded={bell} onClick={() => { setBell(!bell); setMenu(false); }}><Bell size={18} />{notes.length > 0 && <span className="badge info" style={{ padding: '0 7px' }}>{notes.length}</span>}</button>
            {bell && <div className="pop bell">{notes.length ? <><div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 10px 8px', borderBottom: '1px solid var(--line)' }}><span className="mut" style={{ fontSize: 12, flex: 1, minWidth: 0 }}>Balayez une notification pour la supprimer</span><button className="pop-act" onClick={() => dropNotes(notes.map(n => n.id))}>Tout effacer</button></div>
              {notes.map(n => <SwipeRow key={n.id} onDelete={() => dropNotes([n.id])}><div style={{ padding: '8px 10px', fontSize: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}><div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}><b>{n.title}</b><div className="mut">{n.body}</div>{n.code && <div style={{ font: '800 22px Manrope,Inter,sans-serif', letterSpacing: 3, marginTop: 4 }}>{n.code}</div>}</div><button className="pop-del" aria-label="Supprimer la notification" onClick={() => dropNotes([n.id])}><Trash2 size={14} /></button></div></SwipeRow>)}</> : <div className="empty" style={{ padding: 24 }}>Aucune notification</div>}</div>}</div>
          <div ref={refMenu} style={{ position: 'relative' }}><button onClick={() => { setMenu(!menu); setBell(false); }} aria-haspopup="menu" aria-expanded={menu} style={{ display: 'flex', gap: 10, alignItems: 'center', background: 'none', border: 0, cursor: 'pointer', font: 'inherit', padding: 0 }}>
            {u.photoURL ? <img src={u.photoURL} alt="" className="av" /> : <span className="av">{name[0]?.toUpperCase()}</span>}<span className="uinfo hide-m"><b style={{ fontSize: 14 }}>{name}</b><br /><span className="mut" style={{ fontSize: 12 }}>{u.email}</span></span><ChevronDown size={16} className="hide-m" /></button>
            {menu && <div className="pop" role="menu"><div style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)', marginBottom: 6 }}><b style={{ fontSize: 14 }}>{name}</b><div className="mut" style={{ fontSize: 12 }}>{u.email}</div></div>
              <div className="pop-theme"><span className="mut" id="pop-theme-l">Apparence</span><ThemeSwitch /></div>
              {admin && <Link href="/admin/security"><Lock size={15} style={{ verticalAlign: -3, marginRight: 8 }} />Sécurité (2FA)</Link>}
              {!admin && <><Link href="/dashboard/settings"><Settings size={15} style={{ verticalAlign: -3, marginRight: 8 }} />Paramètres et profil</Link><Link href="/dashboard/settings?tab=2fa"><Lock size={15} style={{ verticalAlign: -3, marginRight: 8 }} />Sécurité</Link><Link href="/dashboard/support"><LifeBuoy size={15} style={{ verticalAlign: -3, marginRight: 8 }} />Contact support</Link></>}
              <button onClick={out}><LogOut size={15} style={{ verticalAlign: -3, marginRight: 8 }} />Déconnexion</button></div>}</div>
        </div>
      </header>
      <PageSwipe hrefs={groups.flatMap(g => g.items.filter(n => !n.external).map(n => n.href))} path={path} />
      <div className="page">{(settled !== path || pending > 0) && <PageLoader />}<div style={{ display: settled !== path || pending > 0 ? 'none' : 'block' }}>{!me.locked && (!me.twoFactor || me.mfa) && <PushPrompt app="main" />}{off.some(h => path === h || path.startsWith(h + '/')) ? <div className="card" role="status"><h2 style={{ marginTop: 0 }}>Service momentanément indisponible</h2><p className="mut">Cette section est désactivée pour le moment. Contactez le support si vous avez besoin d’aide.</p></div> : children}</div></div>
    </div>
    <nav className="bnav" aria-label="Menu rapide">{quick.map(h => { const n = all.find(x => x.href === h); if (!n) return null; const I = ICONS[n.icon] ?? LayoutDashboard; return <Link key={h} href={h} className={on(h) ? 'on' : ''}><I size={20} />{n.label.split(' ')[0]}</Link>; })}<button onClick={() => setMob(true)}><Ellipsis size={20} />Menu</button></nav>
  </div>;
}
