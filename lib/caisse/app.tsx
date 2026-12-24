'use client';
import { Fragment, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { signOut } from 'firebase/auth';
import BrandType from '@/components/BrandType';
import PushPrompt from '@/components/PushPrompt';
import { leavePush } from '@/lib/push-client';
import IdleLogout from '@/components/IdleLogout';
import { Clock, BarChart3, ChevronDown, CreditCard, Home, Lock, LogOut, MoreHorizontal, Package, Plus, Receipt, Settings, ShoppingBag, Wallet, X } from 'lucide-react';
import { api, auth, msg, useAuthUser } from '@/lib/client';
import OtpInput from '@/components/OtpInput';
import { RobotCheck, useRobot } from './robot';
import { maskEmail } from './mask';
import { CLink, Logo, ThemeSwitch, dateFr, initial, useBase, useToast } from './ui';
export type Me = { email: string; emailVerified: boolean; shop: any | null; countries: { cc: string; name: string; label: string; dial: string | null }[]; plans: any[]; commissionBps: number; vapid: string | null; waPrice?: { order: number; reminder: number } | null; twoFactor?: { on: boolean; source: 'caisse' | 'coinvera' | null }; mfaRequired?: boolean };
const Ctx = createContext<{ me: Me; reload: () => Promise<void>; toast: (m: string) => void; verify: () => void } | null>(null);
export const useCaisse = () => useContext(Ctx)!;
/** Appel public (sans connexion) : pages de paiement et catalogue du client. */
export async function papi(path: string, init: RequestInit = {}) {
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } }); const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e: any = new Error(j.error || 'error'); e.status = r.status; throw e; } return j;
}
export function Loader() { return <div className="cx-full"><div style={{ display: 'grid', justifyItems: 'center', gap: 18 }}><BrandType name="La caisse" /><span className="cx-spin" role="status" aria-label="Chargement" /></div></div>; }
/** Code demandé à chaque nouvelle connexion quand la double authentification est activée. */
function MfaGate({ onDone, onOut }: { onDone: () => void; onOut: () => void }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const check = async (c: string) => { setBusy(true); setErr(''); try { await api('/api/caisse/2fa', { method: 'POST', body: JSON.stringify({ action: 'verify', code: c }) }); onDone(); } catch (e) { setErr(msg(e)); setCode(''); } setBusy(false); };
  return <div className="cx-full" style={{ padding: 20 }}><div className="cx-card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 16 }}><Logo /><div><h2 style={{ fontSize: 24 }}>Vérification en deux étapes</h2><p className="cx-mut" style={{ marginTop: 6 }}>Saisissez le code à 6 chiffres de votre application d’authentification.</p></div>
    <OtpInput value={code} onChange={setCode} onComplete={check} disabled={busy} invalid={!!err} />{err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn g sm" onClick={onOut}>Se déconnecter</button></div></div>;
}
/** Formulaire de création de la boutique : pays limités à ceux pris en charge par le prestataire de paiement. */
export function ShopForm({ countries, onDone }: { countries: Me['countries']; onDone: () => void }) {
  const [f, setF] = useState({ name: '', cc: '', phone: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false); const c = countries.find(x => x.cc === f.cc); const bot = useRobot();
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/api/caisse/register', { method: 'POST', body: JSON.stringify({ ...f, turnstileToken: bot.token || undefined, phone: (c?.dial && !f.phone.replace(/\D/g, '').startsWith(c.dial) ? c.dial : '') + f.phone.replace(/\D/g, '') }) }); onDone(); } catch (x) { bot.reset(); setErr(msg(x)); setBusy(false); } };
  return <form className="cx-form" onSubmit={go}>
    <label className="cx-lab">Nom de votre boutique<input className="cx-in" required minLength={2} maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Ex. Boutique Aïcha" autoComplete="organization" /></label>
    <label className="cx-lab">Pays<select className="cx-in" required value={f.cc} onChange={e => setF({ ...f, cc: e.target.value })}><option value="">Choisir…</option>{countries.map(x => <option key={x.cc} value={x.cc}>{x.name}</option>)}</select></label>
    <label className="cx-lab">Votre numéro WhatsApp<input className="cx-in" required inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder={c?.dial ? `+${c.dial} …` : '+…'} autoComplete="tel" /></label>
    <RobotCheck bot={bot} onError={setErr} />
    {err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn p w" disabled={busy || !f.cc || bot.wait}>{busy ? 'Création…' : 'Créer ma boutique'}</button>
    <p className="cx-mut cx-xs">La caisse n’est disponible que dans les pays pris en charge par notre partenaire de paiement.</p></form>;
}
export function VerifyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState(''), [err, setErr] = useState(''), [sent, setSent] = useState(false), [busy, setBusy] = useState(false);
  const send = useCallback(async () => { setErr(''); try { await api('/api/caisse/verify', { method: 'POST', body: '{}' }); setSent(true); } catch (e) { setErr(msg(e)); } }, []);
  useEffect(() => { send(); }, [send]);
  const check = async (c: string) => { setBusy(true); setErr(''); try { await api('/api/caisse/verify', { method: 'POST', body: JSON.stringify({ code: c }) }); await auth.currentUser?.getIdToken(true); onDone(); } catch (e) { setErr(msg(e)); setCode(''); } setBusy(false); };
  return <div className="cx-sheet c" role="dialog" aria-modal="true" aria-label="Confirmer l’adresse e-mail"><div><div className="cx-row" style={{ justifyContent: 'space-between' }}><h3>Confirmez votre e-mail</h3><button className="cx-btn sm g" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
    <p className="cx-mut">{sent ? 'Saisissez le code à 6 chiffres envoyé à votre adresse e-mail.' : 'Envoi du code…'}</p><OtpInput value={code} onChange={setCode} onComplete={check} disabled={busy} invalid={!!err} />
    {err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn" onClick={send}>Renvoyer le code</button></div></div>;
}
const NAV = [['/app', 'Accueil', Home, ''], ['/app/commandes', 'Commandes', Receipt, ''], ['/app/produits', 'Produits', Package, ''], ['/app/statistiques', 'Statistiques', BarChart3, 'stats'], ['/app/portefeuille', 'Portefeuille', Wallet, ''], ['/app/abonnement', 'Abonnement', CreditCard, ''], ['/app/parametres', 'Paramètres', Settings, '']] as const;
const SECTIONS: Record<string, string> = { '/app': 'Vente', '/app/portefeuille': 'Argent', '/app/parametres': 'Compte' };
const PLAN_NAME: Record<string, string> = { essentiel: 'Essentiel', pro: 'Pro', business: 'Business' };
/** En-tête de l'application : identité de la boutique, nouvelle vente, thème et menu du compte. */
function AppHeader({ me, out }: { me: Me; out: () => void }) {
  const [open, setOpen] = useState(false), s = me.shop;
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [open]);
  return <header className="cx-bar"><div>
    <CLink to="/app" className="mlogo" aria-label="Accueil"><Logo small /></CLink>
    <div className="who"><b>{s.name}</b><span>{s.subActive ? `Formule ${PLAN_NAME[s.plan] ?? s.plan}${s.tester ? ' · compte de test' : ''}` : 'Abonnement à activer'}</span></div>
    <div className="cx-grow" />
    <div className="cx-hide-m"><ThemeSwitch /></div>
    <div style={{ position: 'relative' }}>
      <button className="cx-ava" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Menu du compte">{initial(s.name)}</button>
      {open && <><div style={{ position: 'fixed', inset: 0, zIndex: 45 }} onClick={() => setOpen(false)} />
        <div className="cx-menu" role="menu"><div className="id"><b>{s.name}</b><span>{maskEmail(me.email)}</span></div>
          <CLink to="/app/abonnement" role="menuitem" onClick={() => setOpen(false)}><CreditCard size={19} />Abonnement{s.subActive ? <span className="cx-badge" style={{ marginLeft: 'auto' }}>{PLAN_NAME[s.plan] ?? s.plan}</span> : null}</CLink>
          <CLink to="/app/parametres" role="menuitem" onClick={() => setOpen(false)}><Settings size={19} />Paramètres</CLink>
          <div className="cx-row" style={{ justifyContent: 'space-between', padding: '8px 12px' }}><span className="cx-mut cx-sm">Thème</span><ThemeSwitch /></div>
          <button className="l" role="menuitem" onClick={out}><LogOut size={19} />Se déconnecter</button></div></>}
    </div></div></header>;
}
export default function AppShell({ children }: { children: React.ReactNode }) {
  const base = useBase(), r = useRouter(), path = usePathname(), { user, ready } = useAuthUser(); const [me, setMe] = useState<Me | null>(null), [bad, setBad] = useState(false), [more, setMore] = useState(false), [ver, setVer] = useState(false); const t = useToast();
  const reload = useCallback(async () => { try { setMe(await api('/api/caisse/me')); setBad(false); } catch (e: any) { if (e?.status === 401) { await signOut(auth); } else setBad(true); } }, []);
  useEffect(() => { if (!ready) return; if (!user) { r.replace(`${base}/connexion?next=${encodeURIComponent(path.replace(new RegExp('^' + base), '') || '/app')}`); return; } reload(); }, [ready, user, reload, r, base, path]);
  useEffect(() => { if ('serviceWorker' in navigator) navigator.serviceWorker.register(base ? base + '/sw' : '/sw', { scope: base ? base + '/' : '/' }).catch(() => {}); }, [base]);
  useEffect(() => { setMore(false); }, [path]);
  const expire = useCallback(async () => { try { sessionStorage.setItem('cvc_expired', '1'); } catch {} await leavePush('caisse'); await signOut(auth); }, []);   // l'effet ci-dessus renvoie vers la connexion
  // Déconnexion de cet appareil seulement : une caisse laissée inactive ne coupe pas les autres sessions du marchand.
  const idle = user ? <IdleLogout onExpire={expire} render={(time, stay) => <div className="cx-ask" role="alertdialog" aria-modal="true" aria-label="Session sur le point d’expirer"><div>
    <span className="ic warn"><Clock size={26} /></span><h3>Toujours là ?</h3><p>Sans activité, la caisse se déconnecte pour votre sécurité.</p><b className="time">{time}</b>
    <div className="bt"><button className="cx-btn" onClick={async () => { await leavePush('caisse'); await signOut(auth); }}>Quitter</button><button className="cx-btn p" autoFocus onClick={stay}>Rester</button></div></div></div>} /> : null;
  if (!ready || (user && !me && !bad)) return <Loader />;
  if (bad) return <div className="cx-full">{idle}<div className="cx-card" style={{ maxWidth: 380, textAlign: 'center', display: 'grid', gap: 12 }}><h3>Service momentanément indisponible</h3><p className="cx-mut">Votre session est conservée.</p><button className="cx-btn p" onClick={() => { setBad(false); reload(); }}>Réessayer</button></div></div>;
  if (!me) return <Loader />;
  if (me.mfaRequired) return <>{idle}<MfaGate onDone={reload} onOut={() => signOut(auth)} /></>;
  if (!me.shop) return <div className="cx-full" style={{ padding: 20 }}>{idle}<div className="cx-card" style={{ width: '100%', maxWidth: 440, display: 'grid', gap: 16 }}><Logo /><div><h2 style={{ fontSize: 24 }}>Créez votre boutique</h2><p className="cx-mut" style={{ marginTop: 6 }}>Dernière étape avant de commencer.</p></div><ShopForm countries={me.countries} onDone={reload} /><button className="cx-btn g sm" onClick={() => signOut(auth)}>Se déconnecter</button></div></div>;
  const s = me.shop; const on = (h: string) => { const p = path.replace(new RegExp('^' + base), '') || '/'; return h === '/app' ? p === '/app' : p.startsWith(h); }; const out = async () => { await leavePush('caisse'); await signOut(auth); r.replace(base + '/'); };
  const days = s.subActive ? Math.max(0, Math.ceil((s.subUntil - Date.now()) / 86400_000)) : 0;
  return <Ctx.Provider value={{ me, reload, toast: t.show, verify: () => setVer(true) }}>
    <div className="cx-app"><aside className="cx-side"><CLink to="/app" aria-label="Accueil"><Logo /></CLink>
      <CLink to="/app/vendre" className="cx-btn p" style={{ margin: '2px 0 12px' }}><Plus size={18} /><span>Nouvelle vente</span></CLink>
      <nav className="cx-nav" aria-label="Menu principal">{NAV.map(([h, l, I, f]) => <Fragment key={h}>{SECTIONS[h] && <h6>{SECTIONS[h]}</h6>}<CLink to={h} className={on(h) ? 'on' : ''} aria-current={on(h) ? 'page' : undefined} title={l}><I size={19} /><span>{l}</span>{f && !s.features.includes(f) ? <Lock className="lock" size={14} aria-label="Formule supérieure" /> : null}</CLink></Fragment>)}</nav>
      <div className="sp" />
      <div className="cx-plan"><b>{s.subActive ? `Formule ${PLAN_NAME[s.plan] ?? s.plan}` : 'Aucun abonnement actif'}</b><span>{s.subActive ? (s.tester ? 'Compte de test' : `Encore ${days} jour${days > 1 ? 's' : ''} · jusqu’au ${dateFr(s.subUntil)}`) : 'Activez-le pour encaisser'}</span>{!s.tester && <CLink to="/app/abonnement" className="cx-btn sm">{s.subActive ? 'Gérer' : 'Choisir une formule'}</CLink>}</div>
      <div className="cx-nav"><button className="l" onClick={out} title="Se déconnecter"><LogOut size={20} /><span>Se déconnecter</span></button></div></aside>
      <div className="cx-col"><AppHeader me={me} out={out} />
        <main className="cx-main"><PushPrompt app="caisse" base={base} />{!me.emailVerified && <div className="cx-warnb" style={{ marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}><span>Confirmez votre adresse e-mail pour pouvoir vous abonner et retirer votre argent.</span><button className="cx-btn sm" onClick={() => setVer(true)}>Confirmer</button></div>}{children}</main></div></div>
    <nav className="cx-bottom" aria-label="Menu principal"><CLink to="/app" className={on('/app') ? 'on' : ''}><Home size={22} /><span>Accueil</span></CLink><CLink to="/app/commandes" className={on('/app/commandes') ? 'on' : ''}><Receipt size={22} /><span>Commandes</span></CLink>
      <CLink to="/app/vendre" className="mid" aria-label="Nouvelle vente"><i><Plus size={26} /></i><span>Vendre</span></CLink><CLink to="/app/portefeuille" className={on('/app/portefeuille') ? 'on' : ''}><Wallet size={22} /><span>Portefeuille</span></CLink><button onClick={() => setMore(true)} className={more ? 'on' : ''}><MoreHorizontal size={22} /><span>Plus</span></button></nav>
    {more && <div className="cx-sheet" onClick={e => e.target === e.currentTarget && setMore(false)}><div role="dialog" aria-label="Plus"><div className="cx-nav" style={{ display: 'grid', gap: 4 }}>{[['/app/produits', 'Produits et catalogue', ShoppingBag], ['/app/statistiques', 'Statistiques', BarChart3], ['/app/abonnement', 'Abonnement', CreditCard], ['/app/parametres', 'Paramètres', Settings]].map(([h, l, I]: any) => <CLink key={h} to={h}><I size={20} /><span>{l}</span></CLink>)}<button className="l" onClick={out}><LogOut size={20} /><span>Se déconnecter</span></button></div><div className="cx-row" style={{ justifyContent: 'space-between' }}><span className="cx-mut cx-sm">Thème</span><ThemeSwitch /></div></div></div>}
    {ver && <VerifyModal onClose={() => setVer(false)} onDone={async () => { setVer(false); await reload(); t.show('Adresse e-mail confirmée'); }} />}{t.node}{idle}</Ctx.Provider>;
}
