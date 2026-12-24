'use client';
import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { enablePush, pushSupported, syncPush, type PushOpts } from '@/lib/push-client';

// Invitation discrète à activer les notifications (le navigateur n'accepte la demande qu'après un clic).
export default function PushPrompt({ app, base }: PushOpts) {
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { (async () => { try {
    if (!(await pushSupported())) return;
    if (Notification.permission === 'granted') return await syncPush({ app, base });
    if (Notification.permission === 'default' && !localStorage.getItem('cv_push_later')) setShow(true);
  } catch { /* sans notifications */ } })(); }, [app, base]);
  if (!show) return null;
  const c = app === 'caisse';
  const on = async () => { setBusy(true); setErr(''); try { await enablePush({ app, base }); setShow(false); } catch { setErr('Activation impossible pour le moment. Réessayez.'); } setBusy(false); };
  const close = () => { try { localStorage.setItem('cv_push_later', '1'); } catch {} setShow(false); };
  return <div className={c ? 'cx-card' : 'card'} role="region" aria-label="Notifications" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16, padding: 16 }}>
    <Bell size={22} aria-hidden />
    <span style={{ flex: 1, minWidth: 200 }}>{err || (c ? 'Soyez prévenu dès qu’un paiement arrive.' : 'Recevez vos paiements et vos codes de carte en notification.')}</span>
    <button className={c ? 'cx-btn sm p' : 'btn sm p'} onClick={on} disabled={busy}>Activer</button><button className={c ? 'cx-btn sm' : 'btn sm'} onClick={close}>Fermer</button></div>;
}
