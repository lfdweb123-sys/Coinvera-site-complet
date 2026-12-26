'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { msg, pub } from '@/lib/client';
import { CLink, Logo, ThemeSwitch, useBase } from './ui';
import { RobotCheck, useRobot } from './robot';
export default function Forgot() {
  const r = useRouter(), base = useBase(), bot = useRobot();
  const [step, setStep] = useState<'email' | 'code'>('email'), [f, setF] = useState({ email: '', code: '', pw: '' }), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const go = async (ev: React.FormEvent) => { ev.preventDefault(); setBusy(true); setE('');
    try {
      if (step === 'email') { await pub('/api/auth/reset-request', { email: f.email.trim(), turnstileToken: bot.token, app: 'caisse' }); setStep('code'); setOk('Si un compte existe pour cette adresse, un code à 6 chiffres vient d’être envoyé.'); }
      else { await pub('/api/auth/reset-confirm', { email: f.email.trim(), code: f.code, password: f.pw }); setOk('Mot de passe modifié. Redirection…'); setTimeout(() => r.push(base + '/connexion'), 1400); }
    } catch (x) { if (step === 'email') bot.reset(); setOk(''); setE(msg(x)); }
    setBusy(false); };
  return <div className="cx-auth" style={{ gridTemplateColumns: '1fr' }}><div className="l"><div className="box">
    <div className="cx-row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><CLink to="/"><Logo /></CLink><ThemeSwitch /></div>
    <div><h1 style={{ fontSize: 28 }}>{step === 'email' ? 'Mot de passe oublié' : 'Nouveau mot de passe'}</h1><p className="cx-mut" style={{ marginTop: 6 }}>{step === 'email' ? 'Saisissez votre e-mail : nous vous envoyons un code.' : `Saisissez le code reçu à ${f.email} et votre nouveau mot de passe.`}</p></div>
    <form className="cx-form" onSubmit={go}>
      {step === 'email' ? <><label className="cx-lab">Adresse e-mail<input className="cx-in" type="email" required autoComplete="email" value={f.email} onChange={x => setF({ ...f, email: x.target.value })} /></label><RobotCheck bot={bot} onError={setE} /></>
        : <><label className="cx-lab">Code à 6 chiffres<input className="cx-in" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" value={f.code} onChange={x => setF({ ...f, code: x.target.value.replace(/\D/g, '').slice(0, 6) })} /></label>
          <label className="cx-lab">Nouveau mot de passe<input className="cx-in" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={f.pw} onChange={x => setF({ ...f, pw: x.target.value })} /></label></>}
      {e && <div className="cx-err" role="alert">{e}</div>}{ok && <p className="cx-mut cx-sm" role="status">{ok}</p>}
      <button className="cx-btn p w" disabled={busy || (step === 'email' && bot.wait)}>{busy ? 'Un instant…' : step === 'email' ? 'Envoyer le code' : 'Modifier le mot de passe'}</button></form>
    <p className="cx-mut cx-sm" style={{ textAlign: 'center' }}><CLink to="/connexion" style={{ color: 'var(--brand)', fontWeight: 700 }}>Se connecter</CLink></p>
  </div></div></div>;
}
