'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeNext } from '@/lib/return-to';
import { GithubAuthProvider, GoogleAuthProvider, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { Check, Eye, EyeOff, Github } from 'lucide-react';
import { GoogleG } from '@/components/Logos';
import { api, auth, msg, touchSession, useAuthUser } from '@/lib/client';
import { CLink, Logo, ThemeSwitch, useBase } from './ui';
import { ShopForm, type Me } from './app';
import { RobotCheck, checkRobot, useRobot } from './robot';
const E: Record<string, string> = { 'auth/invalid-credential': 'E-mail ou mot de passe incorrect.', 'auth/wrong-password': 'E-mail ou mot de passe incorrect.', 'auth/user-not-found': 'E-mail ou mot de passe incorrect.', 'auth/too-many-requests': 'Trop de tentatives : réessayez plus tard.', 'auth/email-already-in-use': 'Cette adresse est déjà utilisée : connectez-vous.', 'auth/weak-password': 'Mot de passe trop faible (8 caractères au moins).', 'auth/invalid-email': 'Adresse e-mail invalide.', 'auth/network-request-failed': 'Réseau indisponible. Réessayez.', 'auth/popup-blocked': 'Votre navigateur a bloqué la fenêtre de connexion : autorisez-la puis réessayez.', 'auth/account-exists-with-different-credential': 'Cette adresse e-mail est déjà liée à un autre mode de connexion : utilisez-le pour vous connecter.', 'auth/unauthorized-domain': 'Connexion indisponible depuis cette adresse pour le moment.', 'auth/cancelled-popup-request': '', 'auth/popup-closed-by-user': '' };
const err = (e: any) => E[e?.code] ?? msg(e);
export default function CaisseAuth({ mode }: { mode: 'login' | 'register' }) {
  const r = useRouter(), base = useBase(), { user, ready } = useAuthUser(), bot = useRobot();
  const [f, setF] = useState({ email: '', pw: '' }), [show, setShow] = useState(false), [e, setE] = useState(''), [busy, setBusy] = useState(false), [step, setStep] = useState<'account' | 'shop'>('account'), [countries, setCountries] = useState<Me['countries']>([]);
  const [expired, setExpired] = useState(false);
  useEffect(() => { try { if (sessionStorage.getItem('cvc_expired')) { setExpired(true); sessionStorage.removeItem('cvc_expired'); } } catch {} }, []);
  const next = () => { const n = new URLSearchParams(location.search).get('next'); return safeNext(n) ? base + n : base + '/app'; };
  useEffect(() => { if (ready && user && step === 'account') { if (mode === 'login') r.replace(next()); else api('/api/caisse/me').then((m: Me) => { if (m.shop || m.mfaRequired) r.replace(base + '/app'); else { setCountries(m.countries); setStep('shop'); } }).catch(() => {}); } }, [ready, user]);   // eslint-disable-line react-hooks/exhaustive-deps
  const social = async (P: any) => { setBusy(true); setE(''); try { await signInWithPopup(auth, new P()); touchSession(); await checkRobot(bot.token).catch(async x => { await signOut(auth); throw x; }); } catch (x) { setE(err(x)); } bot.reset(); setBusy(false); };
  const go = async (ev: React.FormEvent) => { ev.preventDefault(); setBusy(true); setE('');
    try { await checkRobot(bot.token); if (mode === 'login') { await signInWithEmailAndPassword(auth, f.email.trim(), f.pw); touchSession(); r.replace(next()); return; }
      await createUserWithEmailAndPassword(auth, f.email.trim(), f.pw); touchSession(); const m: Me = await api('/api/caisse/me'); setCountries(m.countries); setStep('shop'); } catch (x) { bot.reset(); setE(err(x)); } setBusy(false); };
  const pts = ['Un lien de paiement pour chaque commande', 'Mobile money, carte et virement', 'Catalogue en ligne et relances', 'Portefeuille et retrait sur votre mobile money'];
  return <div className="cx-auth"><div className="l"><div className="box">
    <div className="cx-row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><CLink to="/"><Logo /></CLink><ThemeSwitch /></div>
    {step === 'shop' ? <><div><h1 style={{ fontSize: 28 }}>Votre boutique</h1><p className="cx-mut" style={{ marginTop: 6 }}>Dernière étape : quelques informations.</p></div><ShopForm countries={countries} onDone={() => r.replace(base + '/app/abonnement')} /></>
      : <><div><h1 style={{ fontSize: 28 }}>{mode === 'login' ? 'Bon retour' : 'Créez votre caisse'}</h1><p className="cx-mut" style={{ marginTop: 6 }}>{mode === 'login' ? 'Connectez-vous pour retrouver vos commandes.' : 'Deux minutes pour commencer à encaisser.'}</p></div>
      {expired && mode === 'login' && <div className="cx-warnb" role="status">Vous avez été déconnecté après 30 minutes d’inactivité. Reconnectez-vous.</div>}
      <div className="cx-soc"><button type="button" className="cx-btn" onClick={() => social(GoogleAuthProvider)} disabled={busy || bot.wait}><GoogleG />Google</button><button type="button" className="cx-btn" onClick={() => social(GithubAuthProvider)} disabled={busy || bot.wait}><Github size={20} />GitHub</button></div>
      <div className="cx-sep">{mode === 'login' ? 'ou avec votre e-mail' : 'ou inscription par e-mail'}</div>
      <form className="cx-form" onSubmit={go}><label className="cx-lab">Adresse e-mail<input className="cx-in" type="email" required autoComplete="email" value={f.email} onChange={x => setF({ ...f, email: x.target.value })} /></label>
        <label className="cx-lab">Mot de passe<span style={{ position: 'relative', display: 'block' }}><input className="cx-in" type={show ? 'text' : 'password'} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.pw} onChange={x => setF({ ...f, pw: x.target.value })} style={{ paddingRight: 48 }} /><button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 6, top: 4, width: 40, height: 40, border: 0, background: 'none', cursor: 'pointer', color: 'var(--mut)' }}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>
        <RobotCheck bot={bot} onError={setE} />
        {e && <div className="cx-err" role="alert">{e}</div>}<button className="cx-btn p w" disabled={busy || bot.wait}>{busy ? 'Un instant…' : mode === 'login' ? 'Se connecter' : 'Continuer'}</button>
        {mode === 'login' && <a className="cx-mut cx-sm" href="https://www.coinvera.me/forgot-password" style={{ textAlign: 'center' }}>Mot de passe oublié ?</a>}</form>
      <p className="cx-mut cx-sm" style={{ textAlign: 'center' }}>{mode === 'login' ? 'Pas encore de caisse ? ' : 'Déjà inscrit ? '}<CLink to={mode === 'login' ? '/inscription' : '/connexion'} style={{ color: 'var(--brand)', fontWeight: 700 }}>{mode === 'login' ? 'Créer ma caisse' : 'Se connecter'}</CLink></p>
      {mode === 'register' && <p className="cx-mut cx-xs" style={{ textAlign: 'center' }}>En continuant, vous acceptez les <a href="https://www.coinvera.me/terms" style={{ textDecoration: 'underline' }}>conditions</a> et la <a href="https://www.coinvera.me/privacy" style={{ textDecoration: 'underline' }}>politique de confidentialité</a>.</p>}</>}
  </div></div><aside className="cx-r"><h2>Vendez. Encaissez. Retirez.</h2><ul>{pts.map(p => <li key={p}><Check size={20} /><span>{p}</span></li>)}</ul></aside></div>;
}
