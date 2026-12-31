'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';

export default function AdminTranslate() {
  const [k, setK] = useState(0);
  const d = useData(`/api/admin/translate?k=${k}`);
  const [f, setF] = useState<any>(null), [key, setKey] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (d.data && !f) setF(d.data.settings); }, [d.data, f]);
  if (!d.data || !f) return <><PageHead title="Appels traduits" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (p: object) => setF({ ...f, ...p });
  const save = async () => {
    setE(''); setOk(''); setBusy(true);
    try {
      const { marginBps, perMinuteUsd, streamUsd, minMarginUsd, maxRateUsd, plans, on, phoneOn, callerId } = f;
      await api('/api/admin/translate', { method: 'PUT', body: JSON.stringify({ on, phoneOn, callerId: callerId.trim(), ...(key ? { openaiKey: key } : {}), perMinuteUsd: Number(perMinuteUsd), streamUsd: Number(streamUsd), marginBps: Math.round(Number(marginBps)), minMarginUsd: Number(minMarginUsd), maxRateUsd: Number(maxRateUsd),
        plans: plans.map((p: any) => ({ id: p.id, name: p.name, minutes: Number(p.minutes), days: Number(p.days), priceUsd: Number(p.priceUsd) })) }) });
      setKey(''); setOk('Réglages enregistrés.'); setF(null); setK(k + 1);
    } catch (x) { setE(msg(x)); }
    setBusy(false);
  };
  const num = (name: string, label: string) => <div><label htmlFor={name}>{label}</label><input id={name} className="in" type="number" min="0" step="any" value={f[name]} onChange={x => set({ [name]: x.target.value })} /></div>;
  const plan = (i: number, p: object) => set({ plans: f.plans.map((x: any, j: number) => (j === i ? { ...x, ...p } : x)) });
  const box = (label: string, name: string) => <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f[name]} onChange={x => set({ [name]: x.target.checked })} /><span>{label}</span></label>;
  return <div className="stack"><PageHead title="Appels traduits" sub="Réglages, forfaits et appels." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Service</h2>
      {box('Activer le service', 'on')}{box('Activer les appels téléphoniques', 'phoneOn')}
      <div><label htmlFor="key">Clé API OpenAI {d.data.keySet ? '(enregistrée)' : '(manquante)'}</label><input id="key" className="in" type="password" autoComplete="off" value={key} onChange={x => setKey(x.target.value)} placeholder={d.data.keySet ? 'Laisser vide pour la garder' : ''} /></div>
      <div className="cb-grid">{num('perMinuteUsd', 'Coût OpenAI par minute et par sens ($)')}{num('marginBps', 'Marge (points de base, 3000 = 30 %)')}{num('minMarginUsd', 'Marge minimale par minute ($)')}{num('streamUsd', 'Coût Twilio du son en direct, par minute ($)')}{num('maxRateUsd', 'Tarif téléphonique maximal accepté ($/min)')}
        <div><label htmlFor="caller">Numéro Twilio appelant (voix)</label><input id="caller" className="in" type="tel" placeholder="+1…" value={f.callerId} onChange={x => set({ callerId: x.target.value })} /></div></div>
      <small className="mut">Prix de vente actuel de la traduction : {money(d.data.minuteUnits)} par minute. Le téléphone utilise le compte Twilio des réglages SMS.</small>
    </section>
    <section className="card cb-form"><h2>Forfaits (à l’heure ou mensuels)</h2>
      {f.plans.map((p: any, i: number) => { const info = d.data.plans.find((x: any) => x.id === p.id); return <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 8 }}>
        <div className="cb-grid"><div><label htmlFor={p.id + 'n'}>Nom</label><input id={p.id + 'n'} className="in" value={p.name} onChange={x => plan(i, { name: x.target.value })} /></div>
          <div><label htmlFor={p.id + 'm'}>Minutes</label><input id={p.id + 'm'} className="in" type="number" min="1" value={p.minutes} onChange={x => plan(i, { minutes: x.target.value })} /></div>
          <div><label htmlFor={p.id + 'd'}>Validité (jours)</label><input id={p.id + 'd'} className="in" type="number" min="1" value={p.days} onChange={x => plan(i, { days: x.target.value })} /></div>
          <div><label htmlFor={p.id + 'p'}>Prix ($)</label><input id={p.id + 'p'} className="in" type="number" min="0" step="any" value={p.priceUsd} onChange={x => plan(i, { priceUsd: x.target.value })} /></div></div>
        <small className="mut">{info ? `Coût : ${info.costUsd.toFixed(2)} $. ${info.sellable ? 'En vente.' : 'Masqué : le prix ne couvre pas le coût.'}` : 'Nouveau : enregistrez pour vérifier.'}</small>
        <button className="btn sm d" onClick={() => set({ plans: f.plans.filter((_: any, j: number) => j !== i) })}>Retirer</button></div>; })}
      {f.plans.length < 10 && <button className="btn" onClick={() => set({ plans: [...f.plans, { id: newId().replace(/[^a-z0-9]/g, '').slice(0, 10), name: '', minutes: 60, days: 30, priceUsd: 0 }] })}>Ajouter un forfait</button>}
      <button className="btn p" disabled={busy} onClick={save}>Enregistrer</button>
    </section>
    <section className="card cb-form"><h2>Derniers appels</h2>
      {d.data.sessions.map((s: any) => <div key={s.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}><span style={{ overflowWrap: 'anywhere' }}>{s.user} · {s.langs} · {s.mode === 'phone' ? 'téléphone' : 'en ligne'}</span><br /><small className="mut">{new Date(s.createdAtMs).toLocaleString('fr-FR')} · {s.status}{s.minutes !== null ? ` · ${s.minutes} min · ${money(s.finalUnits)}` : ''}</small></div>)}
      {!d.data.sessions.length && <p className="mut">Aucun.</p>}
    </section>
  </div>;
}
