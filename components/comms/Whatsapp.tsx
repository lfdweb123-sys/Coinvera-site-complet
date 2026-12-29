'use client';
// Relier son numéro WhatsApp : fenêtre officielle de Meta, puis enregistrement automatique chez notre partenaire.
import { useEffect, useRef, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { Err } from '@/components/Wizard';
const STATE: Record<string, [string, string]> = { online: ['ok', 'Actif'], code: ['warn', 'Code attendu'], offline: ['bad', 'Hors ligne'], pending: ['info', 'Activation en cours'] };
export function Whatsapp({ onChange }: { onChange: () => void }) {
  const d = useData('/api/comms/whatsapp'), confirm = useConfirm();
  const [number, setNumber] = useState(''), [name, setName] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [codes, setCodes] = useState<Record<string, string>>({});
  const signup = d.data?.signup, senders: any[] = d.data?.senders ?? [];
  const form = useRef({ number: '', name: '' }); form.current = { number, name };
  const run = async (body: unknown, done: string) => { setE(''); setOk(''); setBusy(true); try { await api('/api/comms/whatsapp', { method: 'POST', body: JSON.stringify(body) }); setOk(done); d.reload(); onChange(); } catch (x) { setE(msg(x)); } setBusy(false); };
  useEffect(() => {
    if (!signup) return;
    const listen = (ev: MessageEvent) => {
      if (!/^https:\/\/([\w-]+\.)*facebook\.com$/.test(ev.origin)) return;
      let data: any; try { data = JSON.parse(ev.data); } catch { return; }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH' && data.data?.waba_id) run({ action: 'connect', wabaId: String(data.data.waba_id), ...form.current }, 'Numéro en cours d’activation.');
      else if (data.event === 'ERROR') setE('La connexion a échoué. Réessayez.');
    };
    window.addEventListener('message', listen);
    if (!document.getElementById('fb-sdk')) { const s = document.createElement('script'); s.id = 'fb-sdk'; s.src = 'https://connect.facebook.net/fr_FR/sdk.js'; s.async = true; s.onload = () => (window as any).FB?.init({ appId: signup.appId, autoLogAppEvents: true, xfbml: false, version: 'v21.0' }); document.body.appendChild(s); }
    return () => window.removeEventListener('message', listen);
  }, [signup?.appId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const connect = () => {
    const FB = (window as any).FB; if (!FB) { setE('Chargement en cours : réessayez dans un instant.'); return; }
    FB.login(() => {}, { config_id: signup.configId, auth_type: 'rerequest', response_type: 'code', override_default_response_type: true, extras: { setup: { solutionID: signup.solutionId } } });
  };
  const remove = async (s: any) => { if (await confirm({ title: 'Déconnecter ce numéro ?', message: `${s.number} ne pourra plus envoyer ni recevoir sur WhatsApp ici.`, confirmLabel: 'Déconnecter', danger: true })) run({ action: 'remove', id: s.id }, 'Numéro déconnecté.'); };
  if (!signup && !senders.length) return null;
  return <section className="card cb-form" aria-labelledby="wa"><h2 id="wa">Mon numéro WhatsApp</h2>
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    {senders.map(s => <div key={s.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{s.number}</b><span className={'badge ' + (STATE[s.state]?.[0] ?? 'info')}>{STATE[s.state]?.[1] ?? s.state}</span></div>
      {s.state === 'code' && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><input className="in" inputMode="numeric" aria-label="Code reçu" placeholder="Code reçu" value={codes[s.id] ?? ''} onChange={x => setCodes(c => ({ ...c, [s.id]: x.target.value.replace(/\D/g, '') }))} /><button className="btn sm" disabled={busy} onClick={() => run({ action: 'verify', id: s.id, code: codes[s.id] ?? '' }, 'Code envoyé.')}>Valider</button></div>}
      {s.removable && <button className="btn sm d" style={{ marginTop: 8 }} disabled={busy} onClick={() => remove(s)}>Déconnecter</button>}
    </div>)}
    {signup && <>
      <div className="cb-grid"><div><label htmlFor="wan">Numéro à connecter (format international)</label><input id="wan" className="in" inputMode="tel" placeholder="+22990000000" value={number} onChange={x => setNumber(x.target.value)} /></div>
        <div><label htmlFor="wam">Nom affiché (votre entreprise)</label><input id="wam" className="in" maxLength={100} value={name} onChange={x => setName(x.target.value)} /></div></div>
      <p className="mut">Meta vous demandera un code envoyé à ce numéro. Avec un numéro Coinvera, lisez-le dans « SMS entrants ». Le numéro ne doit pas déjà être utilisé dans l’application WhatsApp.</p>
      <button className="btn p" disabled={busy || number.replace(/\D/g, '').length < 7 || name.trim().length < 3} onClick={connect}>Connecter</button></>}
  </section>;
}
