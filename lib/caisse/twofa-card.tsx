'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, ShieldCheck } from 'lucide-react';
import { api, msg } from '@/lib/client';
import OtpInput from '@/components/OtpInput';
import { useCaisse } from './app';
export function TwoFaCard() {
  const { me, reload, toast, verify } = useCaisse(), on = !!me.twoFactor?.on, external = me.twoFactor?.source === 'coinvera';
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null), [qr, setQr] = useState(''), [code, setCode] = useState(''), [dis, setDis] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (setup) QRCode.toDataURL(setup.uri, { margin: 1, width: 220 }).then(setQr).catch(() => {}); }, [setup]);
  const call = async (body: object) => { setBusy(true); setErr(''); try { return await api('/api/caisse/2fa', { method: 'POST', body: JSON.stringify(body) }); } catch (x) { setErr(msg(x)); setCode(''); return null; } finally { setBusy(false); } };
  const start = async () => { if (!me.emailVerified) return verify(); const r = await call({ action: 'setup' }); if (r) setSetup(r); };
  const finish = async (action: 'enable' | 'disable', c: string) => { if (await call({ action, code: c })) { setSetup(null); setDis(false); setCode(''); await reload(); toast(action === 'enable' ? 'Double authentification activée' : 'Double authentification désactivée'); } };
  return <section className="cx-card" style={{ display: 'grid', gap: 12 }}>
    <div className="cx-row" style={{ justifyContent: 'space-between' }}><h3><ShieldCheck size={18} style={{ verticalAlign: -3, marginRight: 8 }} />Double authentification</h3><span className={'cx-badge' + (on ? '' : ' n')}>{on ? 'Activée' : 'Désactivée'}</span></div>
    <p className="cx-mut cx-sm">Un code à 6 chiffres de votre application d’authentification (Google Authenticator, Authy…) est demandé à chaque connexion.</p>
    {on && external && <p className="cx-mut cx-sm">Elle utilise le code de votre compte Coinvera et se gère dans les paramètres de ce compte.</p>}
    {on && !external && (dis ? <><span className="cx-lab">Saisissez un code pour la désactiver</span><OtpInput value={code} onChange={setCode} onComplete={c => finish('disable', c)} disabled={busy} invalid={!!err} /><button className="cx-btn" onClick={() => { setDis(false); setCode(''); setErr(''); }}>Annuler</button></> : <button className="cx-btn bad" onClick={() => setDis(true)}>Désactiver</button>)}
    {!on && !setup && <button className="cx-btn p" onClick={start} disabled={busy}>{busy ? 'Préparation…' : 'Activer la double authentification'}</button>}
    {!on && setup && <><p className="cx-sm">1. Scannez ce code avec votre application.</p>{qr && <img src={qr} alt="QR code d’authentification" width={180} height={180} style={{ justifySelf: 'center', borderRadius: 12 }} />}
      <p className="cx-mut cx-sm" style={{ overflowWrap: 'anywhere' }}>Ou saisissez la clé : <b style={{ color: 'var(--ink)' }}>{setup.secret}</b></p><button className="cx-btn sm" onClick={async () => { await navigator.clipboard.writeText(setup.secret).catch(() => {}); toast('Clé copiée'); }}><Copy size={14} />Copier la clé</button>
      <div className="cx-warnb cx-sm">Conservez cette clé en lieu sûr : sans elle et sans votre téléphone, vous ne pourrez plus vous connecter.</div>
      <p className="cx-sm">2. Saisissez le code affiché.</p><OtpInput value={code} onChange={setCode} onComplete={c => finish('enable', c)} disabled={busy} invalid={!!err} /><button className="cx-btn" onClick={() => { setSetup(null); setCode(''); setErr(''); }}>Annuler</button></>}
    {err && <div className="cx-err" role="alert">{err}</div>}
  </section>;
}
