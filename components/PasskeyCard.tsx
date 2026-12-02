'use client';
import { useEffect, useState } from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { addPasskey, passkeyCancelled, passkeySupported } from '@/lib/passkey-client';
const guess = () => { const u = typeof navigator === 'undefined' ? '' : navigator.userAgent; return /iPhone|iPad/i.test(u) ? 'iPhone / iPad' : /Android/i.test(u) ? 'Téléphone Android' : /Windows/i.test(u) ? 'Ordinateur Windows' : /Mac/i.test(u) ? 'Mac' : 'Mon appareil'; };
// Paramètres : activer la connexion par empreinte (ou visage) sur cet appareil, voir et retirer les appareils enregistrés.
export default function PasskeyCard() {
  const list = useData('/api/auth/passkey'), [ok, setOk] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [e, setE] = useState(''), [done, setDone] = useState(''), [name, setName] = useState('');
  useEffect(() => { passkeySupported().then(setOk); setName(guess()); }, []);
  const add = async () => { setE(''); setDone(''); setBusy(true); try { await addPasskey(name); setDone('Empreinte activée sur cet appareil. Vous pouvez maintenant vous connecter avec depuis la page de connexion.'); list.reload(); } catch (x: any) { setE(passkeyCancelled(x) ? 'Opération annulée.' : msg(x)); } setBusy(false); };
  const del = async (id: string) => { if (!confirm('Retirer cet appareil de la connexion par empreinte ?')) return; setE(''); setBusy(true); try { await api('/api/auth/passkey', { method: 'DELETE', body: JSON.stringify({ id }) }); list.reload(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const items: any[] = list.data?.items ?? [];
  return <div className="card"><h3 style={{ fontSize: 19 }}><Fingerprint size={18} aria-hidden style={{ verticalAlign: -3, marginRight: 8 }} />Connexion par empreinte</h3>
    <p className="mut" style={{ margin: '6px 0 14px' }}>Connectez-vous en un geste (empreinte, visage ou code du téléphone), y compris dans l’application installée (PWA). Votre empreinte reste dans le téléphone : Coinvera n’en reçoit jamais de copie.</p>
    {items.length > 0 && <ul className="ck" style={{ margin: '0 0 14px' }}>{items.map(i => <li key={i.id} style={{ justifyContent: 'space-between', gap: 10 }}><span><b>{i.name}</b><br /><small className="mut">Ajouté le {new Date(i.createdAt).toLocaleDateString('fr-FR')}{i.lastUsedAt ? ` · utilisé le ${new Date(i.lastUsedAt).toLocaleDateString('fr-FR')}` : ''}</small></span><button type="button" className="btn sm" disabled={busy} onClick={() => del(i.id)} aria-label={`Retirer ${i.name}`}><Trash2 size={15} aria-hidden /></button></li>)}</ul>}
    {ok === false ? <p className="mut" role="status">Cet appareil ne propose pas la connexion par empreinte (ou elle n’est pas configurée dans ses réglages). Ouvrez cette page depuis votre téléphone après avoir enregistré une empreinte ou un visage.</p> : ok ? <div className="stack" style={{ gap: 10 }}>
      <label className="mut" style={{ fontSize: 13 }}>Nom de cet appareil<input className="input" value={name} maxLength={40} onChange={x => setName(x.target.value)} style={{ marginTop: 4 }} /></label>
      <button type="button" className="btn p" disabled={busy || items.length >= 5} onClick={add}><Fingerprint size={16} aria-hidden /> {busy ? 'Patientez…' : 'Activer sur cet appareil'}</button>
      {items.length >= 5 && <small className="mut">Maximum 5 appareils : retirez-en un pour en ajouter un autre.</small>}</div> : null}
    {e && <div className="err" role="alert" style={{ marginTop: 12 }}>{e}</div>}{done && <div className="okm" role="status" style={{ marginTop: 12 }}>{done}</div>}</div>;
}
