'use client';
import { useEffect, useState } from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { addPasskey, isStandalone, passkeyCancelled, passkeySupported } from '@/lib/passkey-client';
import { LOCK_KEY } from '@/components/AppLock';
import { useConfirm } from '@/components/Confirm';
const guess = () => { const u = typeof navigator === 'undefined' ? '' : navigator.userAgent; return /iPhone|iPad/i.test(u) ? 'iPhone / iPad' : /Android/i.test(u) ? 'Téléphone Android' : /Windows/i.test(u) ? 'Ordinateur Windows' : /Mac/i.test(u) ? 'Mac' : 'Mon appareil'; };
// Paramètres : activer la connexion par empreinte (ou visage) sur cet appareil, voir et retirer les appareils enregistrés.
export default function PasskeyCard() {
  const confirm = useConfirm();
  const list = useData('/api/auth/passkey'), me = useData('/api/me'), [ok, setOk] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [e, setE] = useState(''), [done, setDone] = useState(''), [name, setName] = useState('');
  useEffect(() => { passkeySupported().then(setOk); setName(guess()); }, []);
  const add = async () => { setE(''); setDone(''); setBusy(true); try { await addPasskey(name); setDone('Empreinte activée sur cet appareil. Vous pouvez maintenant vous connecter avec depuis la page de connexion.'); list.reload(); } catch (x: any) { setE(passkeyCancelled(x) ? 'Opération annulée.' : msg(x)); } setBusy(false); };
  const del = async (id: string) => { if (!(await confirm({ title: 'Retirer cet appareil ?', message: 'Il ne pourra plus se connecter par empreinte.', confirmLabel: 'Retirer', danger: true }))) return; setE(''); setBusy(true); try { await api('/api/auth/passkey', { method: 'DELETE', body: JSON.stringify({ id }) }); if (items.length <= 1) { try { localStorage.removeItem('cv_pk'); localStorage.removeItem(LOCK_KEY); } catch { /* ignoré */ } setLock(false); setHasLocal(false); } list.reload(); me.reload(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const items: any[] = list.data?.items ?? [], conf = !!me.data?.passkeyConfirm;
  const [lock, setLock] = useState(false), [hasLocal, setHasLocal] = useState(false);
  useEffect(() => { try { setLock(localStorage.getItem(LOCK_KEY) === '1'); setHasLocal(localStorage.getItem('cv_pk') === '1'); } catch { /* ignoré */ } }, [items.length]);
  const toggleLock = (v: boolean) => { try { v ? localStorage.setItem(LOCK_KEY, '1') : localStorage.removeItem(LOCK_KEY); } catch { /* ignoré */ } setLock(v); };
  const toggleConf = async (v: boolean) => { setE(''); setBusy(true); try { await api('/api/auth/passkey/settings', { method: 'POST', body: JSON.stringify({ enabled: v }) }); me.reload(); } catch (x) { setE(msg(x)); } setBusy(false); };
  return <div className="card"><h3 style={{ fontSize: 19 }}><Fingerprint size={18} aria-hidden style={{ verticalAlign: -3, marginRight: 8 }} />Connexion par empreinte</h3>
    <p className="mut" style={{ margin: '6px 0 14px' }}>Connectez-vous en un geste (empreinte, visage ou code du téléphone), y compris dans l’application installée (PWA). Votre empreinte reste dans le téléphone : Coinvera n’en reçoit jamais de copie.</p>
    {items.length > 0 && <ul className="ck" style={{ margin: '0 0 14px' }}>{items.map(i => <li key={i.id} style={{ justifyContent: 'space-between', gap: 10 }}><span><b>{i.name}</b><br /><small className="mut">Ajouté le {new Date(i.createdAt).toLocaleDateString('fr-FR')}{i.lastUsedAt ? ` · utilisé le ${new Date(i.lastUsedAt).toLocaleDateString('fr-FR')}` : ''}</small></span><button type="button" className="btn sm" disabled={busy} onClick={() => del(i.id)} aria-label={`Retirer ${i.name}`}><Trash2 size={15} aria-hidden /></button></li>)}</ul>}
    {ok === false ? <p className="mut" role="status">Cet appareil ne propose pas la connexion par empreinte (ou elle n’est pas configurée dans ses réglages). Ouvrez cette page depuis votre téléphone après avoir enregistré une empreinte ou un visage.</p> : ok ? <div className="stack" style={{ gap: 10 }}>
      <label className="mut" style={{ fontSize: 13 }}>Nom de cet appareil<input className="input" value={name} maxLength={40} onChange={x => setName(x.target.value)} style={{ marginTop: 4 }} /></label>
      <button type="button" className="btn p" disabled={busy || items.length >= 5} onClick={add}><Fingerprint size={16} aria-hidden /> {busy ? 'Patientez…' : 'Activer sur cet appareil'}</button>
      {items.length >= 5 && <small className="mut">Maximum 5 appareils : retirez-en un pour en ajouter un autre.</small>}</div> : null}
    {items.length > 0 && <div className="stack" style={{ gap: 12, marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><input type="checkbox" checked={conf} disabled={busy} onChange={x => toggleConf(x.target.checked)} style={{ marginTop: 4 }} /><span><b>Confirmer les actions sensibles par empreinte</b><br /><small className="mut">Demandée avant d’afficher les détails d’une carte, de retirer des fonds ou de changer l’adresse de retrait (valable 5 minutes).</small></span></label>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', opacity: hasLocal ? 1 : .6 }}><input type="checkbox" checked={lock} disabled={!hasLocal} onChange={x => toggleLock(x.target.checked)} style={{ marginTop: 4 }} /><span><b>Verrouiller l’application installée</b><br /><small className="mut">{hasLocal ? `L’empreinte est redemandée à chaque ouverture de l’application et après 30 secondes en arrière-plan.${isStandalone() ? '' : ' S’applique à l’application installée (PWA) sur cet appareil.'}` : 'Activez d’abord l’empreinte sur cet appareil.'}</small></span></label></div>}
    {e && <div className="err" role="alert" style={{ marginTop: 12 }}>{e}</div>}{done && <div className="okm" role="status" style={{ marginTop: 12 }}>{done}</div>}</div>;
}
