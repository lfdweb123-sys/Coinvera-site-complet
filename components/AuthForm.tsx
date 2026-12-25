'use client';
import Link from 'next/link';
import { afterLogin, readNext } from '@/lib/return-to';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loginWithPasskey, passkeyCancelled, passkeySupported } from '@/lib/passkey-client';
import { GithubAuthProvider, GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup, updateProfile } from 'firebase/auth';
import { Eye, EyeOff, Github, Fingerprint } from 'lucide-react';
import { api, auth, msg, pub, touchSession, useAuthUser } from '@/lib/client';
import { GoogleG } from '@/components/Logos';
import AuthShell from '@/components/AuthShell';
import OtpInput from '@/components/OtpInput';
import Turnstile from '@/components/Turnstile';
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const E: Record<string, string> = { 'auth/invalid-credential': 'Email ou mot de passe incorrect.', 'auth/too-many-requests': 'Trop de tentatives : réessayez plus tard.', 'auth/email-already-in-use': 'Cette adresse est déjà utilisée.', 'auth/weak-password': 'Mot de passe trop faible (8 caractères minimum).', 'auth/user-disabled': 'Ce compte est désactivé.', 'auth/account-exists-with-different-credential': 'Un compte existe déjà avec une autre méthode de connexion.', 'auth/popup-closed-by-user': 'Connexion annulée.' };
const strength = (p: string) => [p.length >= 8, /[A-Z]/.test(p) && /[a-z]/.test(p), /\d/.test(p), /[^A-Za-z0-9]/.test(p), p.length >= 12].filter(Boolean).length;
export default function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const r = useRouter(); useEffect(() => { readNext(); }, []); const { user } = useAuthUser(); useEffect(() => { if (user && mode !== 'forgot') user.getIdTokenResult().then(async t => { const admin = t.claims.role === 'admin'; if (admin) await fetch('/api/admin/gate', { method: 'POST', headers: { Authorization: 'Bearer ' + t.token } }).catch(() => {}); r.replace(afterLogin(admin)); }); }, [user, mode, r]);
  const [f, setF] = useState({ name: '', company: '', email: '', pw: '', terms: false }), [show, setShow] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'email' | 'reset'>('email'), [code, setCode] = useState(''), [expired, setExpired] = useState(false), [tok, setTok] = useState(''), [rst, setRst] = useState(0), [rstep, setRstep] = useState<'form' | 'code'>('form'), [wait, setWait] = useState(0);
  const codeStep = mode === 'register' && rstep === 'code', needCap = !!SITE_KEY && !(mode === 'forgot' && step === 'reset') && !codeStep, capWait = needCap && !tok;   // un jeton ne sert qu'une fois : le widget est redemandé après chaque tentative
  const fresh = () => { setTok(''); setRst(n => n + 1); };
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const [off, setOff] = useState(false);
  useEffect(() => { try { if (mode === 'login' && sessionStorage.getItem('cv_method_off')) { sessionStorage.removeItem('cv_method_off'); setOff(true); } } catch { /* ignoré */ } }, [mode]);
  useEffect(() => { if (mode === 'login' && sessionStorage.getItem('cv_expired')) { sessionStorage.removeItem('cv_expired'); setExpired(true); } }, [mode]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const go = async (fn: () => Promise<void>) => { setErr(''); setOk(''); setBusy(true); try { await fn(); } catch (x: any) { fresh(); setErr(E[x?.code] ?? (x?.message && !String(x.message).includes('Firebase') ? msg(x) : 'Une erreur est survenue. Vérifiez les champs.')); } setBusy(false); };
  const social = (P: any) => go(async () => { const c = await signInWithPopup(auth, new P()); touchSession(); await api('/api/auth/init', { method: 'POST', body: JSON.stringify({ fullName: c.user.displayName || c.user.email!.split('@')[0], company: '', turnstileToken: tok }) }); r.push(afterLogin(false)); });
  const [pk, setPk] = useState(false); useEffect(() => { if (mode === 'login') passkeySupported().then(setPk); }, [mode]);
  const bio = () => go(async () => { try { await loginWithPasskey(); } catch (x: any) { if (passkeyCancelled(x)) return; throw x; } touchSession(); r.push(afterLogin(false)); });
  const submit = (e: React.FormEvent) => { e.preventDefault(); go(async () => {
    if (mode === 'forgot') {
      if (step === 'email') { await pub('/api/auth/reset-request', { email: f.email, turnstileToken: tok }); setStep('reset'); setOk('Si un compte existe pour cette adresse, un code à 6 chiffres vient d’être envoyé.'); return; }
      await pub('/api/auth/reset-confirm', { email: f.email, code, password: f.pw }); setOk('Mot de passe modifié. Redirection…'); setTimeout(() => r.push('/login'), 1400); return; }
    if (mode === 'login') { if (needCap) await pub('/api/auth/captcha', { token: tok }); await signInWithEmailAndPassword(auth, f.email, f.pw); touchSession(); return; }
    if (!f.terms) throw { code: 'x' };
    if (rstep === 'form') {   // 1) le code part par e-mail : AUCUN compte n'est créé à ce stade
      const tk = needCap ? (await pub('/api/auth/captcha', { token: tok })).ticket : undefined;
      await pub('/api/auth/signup-start', { email: f.email, fullName: f.name, company: f.company, captchaTicket: tk });
      setRstep('code'); setCode(''); setWait(60); setOk(`Un code à 6 chiffres vient d’être envoyé à ${f.email}. Votre compte ne sera créé qu’une fois ce code validé.`); return;
    }
    // 2) le code est vérifié, puis seulement le compte est créé (adresse déjà vérifiée) ; connexion immédiate
    await pub('/api/auth/signup-complete', { email: f.email, code, password: f.pw, fullName: f.name, company: f.company });
    await signInWithEmailAndPassword(auth, f.email, f.pw); touchSession(); }); };
  const resend = () => go(async () => { await pub('/api/auth/signup-start', { email: f.email, fullName: f.name, company: f.company, resend: true }); setWait(60); setCode(''); setOk('Un nouveau code vient d’être envoyé.'); });
  const backToForm = () => { setRstep('form'); setCode(''); setOk(''); setErr(''); fresh(); };
  const sc = strength(f.pw), col = ['#E5EAF2', '#D14343', '#D14343', '#E0A100', '#0E9F6E', '#0E9F6E'][sc];
  const title = mode === 'login' ? 'Connexion' : mode === 'register' ? (codeStep ? 'Vérifiez votre e-mail' : 'Créer un compte') : step === 'email' ? 'Mot de passe oublié' : 'Nouveau mot de passe';
  const sub = mode === 'login' ? 'Saisissez votre email et votre mot de passe pour accéder à votre compte.' : mode === 'register' ? (codeStep ? `Saisissez le code reçu à ${f.email} pour créer votre compte.` : 'Configurez votre compte marchand pour commencer à accepter des paiements.') : step === 'email' ? 'Saisissez votre email : nous vous envoyons un code de réinitialisation.' : `Saisissez le code reçu à ${f.email} puis choisissez un nouveau mot de passe.`;
  const pwField = (ph: string, ac: string) => <div className="pw" style={{ marginTop: 14 }}><input className="in fill" type={show ? 'text' : 'password'} required minLength={8} value={f.pw} onChange={set('pw')} autoComplete={ac} placeholder={ph} aria-label={ph} style={{ paddingRight: 52 }} /><button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button></div>;
  return <AuthShell title={title} sub={sub} foot={<p style={{ textAlign: 'center', marginTop: 22 }}>{mode === 'login' ? <Link href="/register" style={{ fontWeight: 600 }}>Créer un compte</Link> : <>{mode === 'register' ? 'Vous avez déjà un compte ? ' : ''}<Link href="/login" style={{ fontWeight: 600 }}>Connexion</Link></>}</p>}>
    {off && <div className="note" role="status">Cette méthode de connexion est désactivée sur votre compte. Utilisez l’empreinte ou une autre méthode active (réactivable dans Paramètres).</div>}
    {expired && <div className="note" role="status">Vous avez été déconnecté après 30 minutes d’inactivité. Reconnectez-vous pour continuer.</div>}
    {mode === 'login' && pk && <button type="button" className="btn p lg full" onClick={bio} disabled={busy} style={{ minHeight: 54, marginBottom: 12 }}><Fingerprint size={20} aria-hidden /> Se connecter avec l’empreinte</button>}
    {mode !== 'forgot' && !codeStep && <><div className="g2" style={{ gap: 10 }}><button className="btn lg" onClick={() => social(GoogleAuthProvider)} disabled={busy || capWait} style={{ minHeight: 54 }}><GoogleG />Google</button><button className="btn lg" onClick={() => social(GithubAuthProvider)} disabled={busy || capWait} style={{ minHeight: 54 }}><Github size={20} />GitHub</button></div>
      <div className="sep">{mode === 'login' ? 'Ou connexion par email' : 'Ou inscription par email'}</div></>}
    <form onSubmit={submit}>
      {mode === 'register' && !codeStep && <div className="g2" style={{ gap: 10 }}><input className="in fill" required minLength={2} value={f.name} onChange={set('name')} autoComplete="name" placeholder="Nom complet" aria-label="Nom complet" /><input className="in fill" required value={f.company} onChange={set('company')} autoComplete="organization" placeholder="Entreprise ou projet" aria-label="Entreprise ou projet" /></div>}
      {!(mode === 'forgot' && step === 'reset') && !codeStep && <input className="in fill" style={{ marginTop: mode === 'register' ? 14 : 0 }} type="email" required value={f.email} onChange={set('email')} autoComplete="email" placeholder="Adresse email" aria-label="Adresse email" />}
      {codeStep && <div style={{ margin: '4px 0 6px' }}><OtpInput value={code} onChange={setCode} invalid={!!err} /></div>}
      {mode === 'forgot' && step === 'reset' && <div style={{ margin: '4px 0 6px' }}><OtpInput value={code} onChange={setCode} invalid={!!err} /></div>}
      {mode === 'login' && pwField('Mot de passe', 'current-password')}{mode === 'register' && !codeStep && pwField('Mot de passe', 'new-password')}{mode === 'forgot' && step === 'reset' && pwField('Nouveau mot de passe', 'new-password')}
      {((mode === 'register' && !codeStep) || (mode === 'forgot' && step === 'reset')) && f.pw && <div className="str"><i style={{ width: sc * 20 + '%', background: col }} /></div>}
      {mode === 'login' && <div style={{ textAlign: 'right', margin: '14px 0 6px' }}><Link href="/forgot-password" className="mut">Mot de passe oublié ?</Link></div>}
      {mode === 'register' && !codeStep && <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 400, marginTop: 16 }}><input type="checkbox" checked={f.terms} onChange={set('terms')} required style={{ marginTop: 4, width: 18, height: 18 }} /><span>J’accepte les <Link href="/terms" target="_blank" style={{ textDecoration: 'underline', color: 'inherit' }}>conditions d’utilisation</Link> et la <Link href="/privacy" target="_blank" style={{ textDecoration: 'underline', color: 'inherit' }}>politique de confidentialité</Link>.</span></label>}
      {needCap && <div style={{ marginTop: 16 }}><Turnstile siteKey={SITE_KEY} onToken={setTok} resetKey={rst} onError={() => setErr('Impossible de charger la vérification anti-robot. Rechargez la page ou désactivez votre bloqueur de contenu.')} /></div>}
      {err && <div className="err" role="alert">{err}</div>}{ok && <div className="okm">{ok}</div>}
      <button className="btn p lg full" style={{ marginTop: 20, minHeight: 56 }} disabled={busy || capWait || (mode === 'forgot' && step === 'reset' && code.length < 6) || (codeStep && code.length < 6)}>{busy ? 'Patientez…' : mode === 'login' ? 'Se connecter' : mode === 'register' ? (codeStep ? 'Valider et créer mon compte' : 'Recevoir le code de vérification') : step === 'email' ? 'Envoyer le code' : 'Modifier le mot de passe'}</button>
      {codeStep && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginTop: 16 }}><button type="button" className="btn sm" onClick={resend} disabled={busy || wait > 0}>{wait > 0 ? `Renvoyer le code (${wait} s)` : 'Renvoyer le code'}</button><button type="button" className="btn sm" onClick={backToForm} disabled={busy}>Modifier mes informations</button></div>}</form>
  </AuthShell>;
}
