'use client';
import { useCallback, useEffect, useState } from 'react';
import { msg } from '@/lib/client';
import { RobotCheck, useRobot } from './robot';
const CATS = ['Support technique', 'Paiement', 'Retrait', 'Compte', 'Autre'];
export default function ContactForm({ robot }: { robot: boolean }) {
  const bot = useRobot(), [f, setF] = useState({ name: '', email: '', subject: '', category: CATS[0], message: '', website: '' });
  const [cap, setCap] = useState({ question: '…', token: '' }), [ans, setAns] = useState(''), [e, setE] = useState(''), [s, setS] = useState<'' | 'busy' | 'ok'>('');
  const load = useCallback(async () => { try { setCap(await (await fetch('/api/captcha', { cache: 'no-store' })).json()); setAns(''); } catch { /* réessai à l'envoi */ } }, []);
  useEffect(() => { if (!robot) load(); }, [load, robot]);   // calcul de secours seulement sans Turnstile
  const set = (k: string) => (x: any) => setF({ ...f, [k]: x.target.value });
  const submit = async (ev: React.FormEvent) => { ev.preventDefault(); setE(''); setS('busy');
    try {
      const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, source: 'caisse', ...(robot ? { turnstileToken: bot.token } : { captchaToken: cap.token, captchaAnswer: ans }) }) });
      if (r.ok) { setS('ok'); return; }
      throw new Error((await r.json().catch(() => ({}))).error || 'error');
    } catch (x) { setS(''); setE(msg(x)); if (robot) bot.reset(); else load(); } };
  if (s === 'ok') return <div className="cx-card" role="status"><h1 style={{ fontSize: 26 }}>Message envoyé</h1><p className="cx-mut" style={{ marginTop: 8 }}>Merci ! Nous vous répondrons par e-mail.</p></div>;
  return <form className="cx-card cx-form" onSubmit={submit}><div><h1 style={{ fontSize: 28 }}>Contact</h1><p className="cx-mut" style={{ marginTop: 6 }}>Écrivez-nous, nous vous répondons par e-mail.</p></div>
    <label className="cx-lab">Nom<input className="cx-in" required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>
    <label className="cx-lab">Adresse e-mail<input className="cx-in" type="email" required autoComplete="email" value={f.email} onChange={set('email')} /></label>
    <label className="cx-lab">Sujet<input className="cx-in" required minLength={3} maxLength={120} value={f.subject} onChange={set('subject')} /></label>
    <label className="cx-lab">Catégorie<select className="cx-in" value={f.category} onChange={set('category')}>{CATS.map(c => <option key={c}>{c}</option>)}</select></label>
    <label className="cx-lab">Message<textarea className="cx-in" rows={6} required minLength={10} maxLength={4000} value={f.message} onChange={set('message')} /></label>
    <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} value={f.website} onChange={set('website')} />
    {robot ? <RobotCheck bot={bot} onError={setE} /> : <label className="cx-lab">Combien font {cap.question} ?<input className="cx-in" inputMode="numeric" required value={ans} onChange={x => setAns(x.target.value.replace(/[^0-9-]/g, ''))} /></label>}
    {e && <div className="cx-err" role="alert">{e}</div>}
    <button className="cx-btn p w" disabled={s === 'busy' || (robot ? bot.wait : !cap.token)}>{s === 'busy' ? 'Envoi…' : 'Envoyer'}</button></form>;
}
