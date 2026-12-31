'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money } from '@/components/comms/Messaging';
import { openAudio } from './audio';

const STATE: Record<string, string> = { waiting: 'En attente', active: 'En cours', ending: 'Fin en cours', ended: 'Terminé' };
export default function Room({ id }: { id: string }) {
  const url = `/api/translate/${encodeURIComponent(id)}`;
  const [k, setK] = useState(0);
  const d = useData(`${url}?k=${k}`), confirm = useConfirm();
  const [s, setS] = useState<any>(null), [live, setLive] = useState(false), [peer, setPeer] = useState(false), [muted, setMuted] = useState(false), [note, setNote] = useState(''), [e, setE] = useState('');
  const [heard, setHeard] = useState(''), [said, setSaid] = useState('');
  const ws = useRef<WebSocket | null>(null), audio = useRef<Awaited<ReturnType<typeof openAudio>> | null>(null), wanted = useRef(false), retry = useRef(0);
  useEffect(() => { if (d.data) setS(d.data.session); }, [d.data]);
  // Tant que l'appel n'est pas terminé, on relit son état (utile pour les appels téléphoniques).
  useEffect(() => { if (!s || s.status === 'ended' || live) return; const t = setInterval(() => setK(x => x + 1), 5000); return () => clearInterval(t); }, [s, live]);
  const shut = useCallback(() => { wanted.current = false; ws.current?.close(); ws.current = null; audio.current?.close(); audio.current = null; setLive(false); setPeer(false); }, []);
  useEffect(() => shut, [shut]);
  const connect = useCallback(async () => {
    const fresh = await api(url); setS(fresh.session);
    if (!fresh.token) { shut(); return; }
    const sock = new WebSocket(`${location.protocol === 'http:' ? 'ws' : 'wss'}://${location.host}/api/translate/ws`); ws.current = sock;
    sock.onopen = () => sock.send(JSON.stringify({ type: 'hello', token: fresh.token }));
    sock.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === 'ready') { retry.current = 0; setNote(''); }
      else if (m.type === 'peer') setPeer(m.connected);
      else if (m.type === 'audio') audio.current?.play(m.data);
      else if (m.type === 'text') setHeard(x => (x + m.delta).slice(-3000));
      else if (m.type === 'mine') setSaid(x => (x + m.delta).slice(-3000));
      else if (m.type === 'warning') setNote('La traduction a rencontré un problème. Elle reprend automatiquement.');
      else if (m.type === 'ended') { shut(); setK(x => x + 1); }
    };
    sock.onclose = () => {
      if (ws.current !== sock || !wanted.current) return;
      if (++retry.current > 5) { shut(); setE('La connexion a été perdue. Appuyez sur « Parler » pour reprendre.'); return; }
      setNote('Reconnexion…'); setTimeout(() => { if (wanted.current) connect().catch(() => shut()); }, retry.current * 500);
    };
  }, [url, shut]);
  const start = async () => {
    setE(''); setNote('');
    try {
      audio.current = await openAudio(b => { const w = ws.current; if (w?.readyState === 1 && w.bufferedAmount < 500_000) w.send(JSON.stringify({ type: 'audio', data: b })); });
      audio.current.mute(muted); wanted.current = true; retry.current = 0; setLive(true); await connect();
    } catch (x: any) { shut(); setE(x?.name === 'NotAllowedError' ? 'Autorisez le micro pour parler.' : x?.name === 'NotFoundError' ? 'Aucun micro détecté.' : msg(x)); }
  };
  const stop = async () => {
    if (!(await confirm({ title: 'Terminer l’appel ?', message: 'Le temps non utilisé revient sur votre solde.', confirmLabel: 'Terminer', danger: true }))) return;
    setE(''); shut();
    try { setS(await api(url, { method: 'POST' })); setK(x => x + 1); } catch (x) { setE(msg(x)); }
  };
  if (!s) return <div className="stack"><PageHead title="Appel traduit" /><Err m={d.error} /></div>;
  const over = ['ended', 'ending'].includes(s.status), link = s.code && typeof location !== 'undefined' ? `${location.origin}/dashboard/services/live-translation?join=${s.code}` : '';
  return <div className="stack"><PageHead title="Appel traduit" sub={s.mode === 'phone' ? 'Appel téléphonique' : 'Appel entre utilisateurs Coinvera'} />
    <Err m={e || d.error} />{note && <p className="mut" role="status">{note}</p>}
    <section className="card cb-form">
      <div><span className={'badge ' + (s.status === 'active' ? 'ok' : over ? 'info' : 'warn')}>{STATE[s.status] ?? s.status}</span>{live && <small className="mut"> {peer ? 'Votre correspondant est là.' : 'En attente de votre correspondant…'}</small>}</div>
      {s.mode === 'phone' && !over && <p>Décrochez votre téléphone, écoutez l’annonce puis appuyez sur 1. Votre correspondant fait de même.</p>}
      {link && <div style={{ display: 'grid', gap: 6 }}><small className="mut">Envoyez ce lien à votre correspondant (il doit avoir un compte Coinvera).</small><input className="in" readOnly value={link} aria-label="Lien d’invitation" onFocus={x => x.target.select()} /><button className="btn sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setNote('Lien copié.'))}>Copier</button></div>}
      {!over && s.mode === 'app' && <>
        <p className="mut">Votre voix est traitée par un service d’intelligence artificielle. Utilisez des écouteurs pour éviter l’écho.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!live ? <button className="btn p" onClick={start}>Parler</button> : <><button className="btn" aria-pressed={muted} onClick={() => { audio.current?.mute(!muted); setMuted(!muted); }}>{muted ? 'Réactiver le micro' : 'Couper le micro'}</button><button className="btn" onClick={shut}>Pause</button></>}
        </div></>}
      {!over && <button className="btn d" onClick={stop}>Terminer</button>}
      {over && <div>{s.usedMinutes !== null && <>Durée traduite : {s.usedMinutes} min</>}{s.owner && s.finalUnits !== null && <> · facturé : {money(s.finalUnits)}</>}</div>}
      <Link href="/dashboard/services/live-translation">Retour aux appels</Link>
    </section>
    {s.mode === 'app' && (heard || said) && <section className="card cb-form" aria-live="polite">
      {heard && <div><small className="mut">Ce que dit votre correspondant</small><div style={{ whiteSpace: 'pre-wrap' }}>{heard}</div></div>}
      {said && <div><small className="mut">Ce qu’il entend de vous</small><div style={{ whiteSpace: 'pre-wrap' }}>{said}</div></div>}
    </section>}
    {over && d.data?.lines?.length > 0 && <section className="card cb-form"><h2>Texte conservé</h2>
      {d.data.lines.map((l: any, i: number) => <div key={i}><small className="mut">{l.mine ? 'Vous' : 'Correspondant'}</small><div style={{ whiteSpace: 'pre-wrap' }}>{l.text}</div></div>)}
      <button className="btn d" onClick={async () => { if (!(await confirm({ title: 'Effacer le texte ?', message: 'Il sera supprimé pour les deux participants.', confirmLabel: 'Effacer', danger: true }))) return; try { await api(url, { method: 'DELETE' }); setK(x => x + 1); } catch (x) { setE(msg(x)); } }}>Effacer</button>
    </section>}
  </div>;
}
