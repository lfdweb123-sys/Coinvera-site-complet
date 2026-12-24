'use client';
import { useEffect, useState } from 'react';
import { disablePush, enablePush, pushOn, pushSupported } from '@/lib/push-client';

export default function PushSettings() {
  const [st, setSt] = useState<'on' | 'off' | 'na' | 'blocked'>('na'), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { pushSupported().then(ok => setSt(!ok ? 'na' : Notification.permission === 'denied' ? 'blocked' : pushOn() ? 'on' : 'off')).catch(() => {}); }, []);
  const toggle = async () => { setBusy(true); setErr(''); try { if (st === 'on') { await disablePush({ app: 'main' }); setSt('off'); } else setSt((await enablePush({ app: 'main' })) ? 'on' : 'blocked'); } catch { setErr('Activation impossible pour le moment. Réessayez.'); } setBusy(false); };
  return <div className="card"><h3 style={{ fontSize: 19 }}>Notifications</h3>
    <p className="mut" style={{ margin: '6px 0 16px' }}>{st === 'na' ? 'Non disponibles sur ce navigateur. Sur iPhone, installez d’abord l’application (iOS 16.4 ou plus).' : st === 'blocked' ? 'Bloquées par le navigateur : autorisez-les dans les réglages du site.' : st === 'on' ? 'Activées sur cet appareil.' : 'Recevez vos alertes sur cet appareil, même quand le site est fermé.'}</p>
    {err && <div className="err" role="alert">{err}</div>}
    {(st === 'on' || st === 'off') && <button className={'btn btn-ctr' + (st === 'off' ? ' p' : '')} onClick={toggle} disabled={busy}>{st === 'on' ? 'Désactiver' : 'Activer'}</button>}</div>;
}
