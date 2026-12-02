'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, LogOut } from 'lucide-react';
import { LogoMark } from '@/components/Illustrations';
import { logout, msg } from '@/lib/client';
import { confirmWithPasskey, isStandalone } from '@/lib/passkey-client';
export const LOCK_KEY = 'cv_applock', LOCK_AFTER_MS = 30_000;
// Verrouillage de l'application installée (PWA) : l'empreinte est redemandée à chaque ouverture, et quand l'application est restée en arrière-plan plus de 30 s.
// C'est un verrou d'affichage sur CET appareil (la session reste ouverte) : il protège contre quelqu'un qui prend le téléphone déverrouillé.
export default function AppLock() {
  const [locked, setLocked] = useState(false), [e, setE] = useState(''), [busy, setBusy] = useState(false), hiddenAt = useRef(0);
  const on = () => { try { return localStorage.getItem(LOCK_KEY) === '1' && isStandalone(); } catch { return false; } };
  const unlock = useCallback(async () => { setE(''); setBusy(true); try { await confirmWithPasskey(); setLocked(false); } catch (x) { setE(msg(x)); } setBusy(false); }, []);
  useEffect(() => { if (on()) { setLocked(true); void unlock(); } }, [unlock]);
  useEffect(() => {
    const vis = () => { if (document.hidden) { hiddenAt.current = Date.now(); return; } if (on() && hiddenAt.current && Date.now() - hiddenAt.current > LOCK_AFTER_MS) { hiddenAt.current = 0; setLocked(true); void unlock(); } };
    document.addEventListener('visibilitychange', vis); return () => document.removeEventListener('visibilitychange', vis);
  }, [unlock]);
  if (!locked) return null;
  return <div role="dialog" aria-modal="true" aria-label="Application verrouillée" style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'var(--bg)', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
    <div className="stack" style={{ gap: 14, maxWidth: 340, justifyItems: 'center' }}><LogoMark s={56} /><h2 style={{ margin: 0 }}>Application verrouillée</h2><p className="mut" style={{ margin: 0 }}>Utilisez votre empreinte ou votre visage pour continuer.</p>
      {e && <div className="err" role="alert">{e}</div>}
      <button type="button" className="btn p lg full" disabled={busy} onClick={unlock}><Fingerprint size={20} aria-hidden /> {busy ? 'Patientez…' : 'Déverrouiller'}</button>
      <button type="button" className="btn full" onClick={() => logout().then(() => location.assign('/login'))}><LogOut size={16} aria-hidden /> Se déconnecter</button></div></div>;
}
