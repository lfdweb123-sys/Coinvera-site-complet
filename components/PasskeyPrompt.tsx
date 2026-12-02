'use client';
import { useEffect, useState } from 'react';
import { Fingerprint } from 'lucide-react';
import Dismissible from '@/components/Dismissible';
import { msg } from '@/lib/client';
import { addPasskey, passkeyCancelled, passkeySupported } from '@/lib/passkey-client';
const deviceName = () => { const u = navigator.userAgent; return /iPhone|iPad/i.test(u) ? 'iPhone / iPad' : /Android/i.test(u) ? 'Téléphone Android' : /Windows/i.test(u) ? 'Ordinateur Windows' : /Mac/i.test(u) ? 'Mac' : 'Mon appareil'; };
// Proposition unique après connexion : activer l'empreinte sur cet appareil (fermable, ne revient qu'après 30 jours).
export default function PasskeyPrompt() {
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [e, setE] = useState(''), [done, setDone] = useState(false);
  useEffect(() => { try { if (localStorage.getItem('cv_pk') === '1') return; } catch { /* ignoré */ } passkeySupported().then(setShow); }, []);
  if (!show) return null;
  const go = async () => { setE(''); setBusy(true); try { await addPasskey(deviceName()); setDone(true); } catch (x: any) { setE(passkeyCancelled(x) ? '' : msg(x)); } setBusy(false); };
  return <Dismissible id="passkey-prompt" days={30}><div className="rsv-note" role="status" style={{ marginBottom: 14 }}>
    {done ? <b>Empreinte activée sur cet appareil. Vous pouvez maintenant vous connecter avec.</b> : <><b><Fingerprint size={16} aria-hidden style={{ verticalAlign: -3 }} /> Connectez-vous plus vite avec votre empreinte</b>
      <p style={{ margin: '6px 0 10px' }}>Activez l’empreinte ou le visage sur cet appareil : plus de mot de passe à saisir. Votre empreinte reste dans le téléphone.</p>
      {e && <div className="err" role="alert" style={{ marginBottom: 8 }}>{e}</div>}<button type="button" className="btn p sm" disabled={busy} onClick={go}>{busy ? 'Patientez…' : 'Activer l’empreinte'}</button></>}</div></Dismissible>;
}
