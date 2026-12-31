'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money, newId } from '@/components/comms/Messaging';

export default function TranslateHome() {
  const [k, setK] = useState(0);
  const d = useData(`/api/translate?k=${k}`), router = useRouter(), confirm = useConfirm();
  const [f, setF] = useState({ mode: 'app', myLang: 'fr', peerLang: 'en', maxMinutes: 10, history: false, consent: false, myPhone: '', peerPhone: '' });
  const [q, setQ] = useState<any>(null), [code, setCode] = useState(''), [join, setJoin] = useState({ consent: false, history: false }), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setCode(new URLSearchParams(location.search).get('join') ?? ''); }, []);
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); if ('mode' in p || 'myPhone' in p || 'peerPhone' in p) setQ(null); };
  const post = (body: object) => api('/api/translate', { method: 'POST', body: JSON.stringify(body) });
  const run = async (fn: () => Promise<void>) => { setE(''); setOk(''); setBusy(true); try { await fn(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const open = (id: string) => router.push(`/dashboard/services/live-translation/${encodeURIComponent(id)}`);
  const askPrice = () => run(async () => { setQ(await post({ action: 'quote', mode: f.mode, ...(f.mode === 'phone' ? { myPhone: f.myPhone, peerPhone: f.peerPhone } : {}) })); });
  const perMin = q ? q.minuteUnits + q.carrierUnits : 0;
  const packMin = q ? Math.min(f.maxMinutes, Math.floor(q.packSeconds / 60)) : 0;
  const reserve = q ? (f.maxMinutes - packMin) * q.minuteUnits + f.maxMinutes * q.carrierUnits : 0;
  const create = () => run(async () => {
    if (!(await confirm({ title: 'Lancer l’appel ?', message: `${money(reserve)} sont réservés. Seules les minutes utilisées sont facturées.`, confirmLabel: 'Lancer' }))) return;
    const { mode, myPhone, peerPhone, ...rest } = f;
    open((await post({ action: 'create', requestId: newId(), mode, ...rest, maxPerMinuteUnits: perMin, ...(mode === 'phone' ? { myPhone, peerPhone } : {}) })).id);
  });
  const buy = (p: any) => run(async () => {
    if (!(await confirm({ title: 'Acheter ce forfait ?', message: `${p.name} : ${p.minutes} minutes pendant ${p.days} jours pour ${money(p.priceUnits)}.`, confirmLabel: 'Acheter' }))) return;
    await post({ action: 'plan', planId: p.id, requestId: newId(), maxUnits: p.priceUnits }); setOk('Forfait ajouté.'); setK(k + 1);
  });
  const lang = (key: 'myLang' | 'peerLang', label: string) => <div><label htmlFor={key}>{label}</label><select id={key} className="in" value={f[key]} onChange={x => set({ [key]: x.target.value })}>{(d.data?.languages ?? []).map(([c, n]: [string, string]) => <option key={c} value={c}>{n}</option>)}</select></div>;
  const check = (label: string, v: boolean, on: (v: boolean) => void) => <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={v} onChange={x => on(x.target.checked)} /><span>{label}</span></label>;
  const AI = 'J’accepte que ma voix soit traitée par un service d’intelligence artificielle pour la traduction';
  return <div className="stack"><PageHead title="Appels traduits" sub="Parlez chacun dans votre langue, la traduction suit en direct." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {d.data && !d.data.on && <p className="mut">Ce service n’est pas encore activé.</p>}
    {code && <section className="card cb-form"><h2>Rejoindre un appel</h2>
      {check(AI, join.consent, v => setJoin({ ...join, consent: v }))}
      {check('J’accepte que le texte traduit soit conservé (seulement si l’autre participant l’accepte aussi)', join.history, v => setJoin({ ...join, history: v }))}
      <button className="btn p" disabled={busy || !join.consent} onClick={() => run(async () => open((await post({ action: 'join', code, ...join })).id))}>Rejoindre</button>
    </section>}
    {d.data?.on && <section className="card cb-form"><h2>Nouvel appel</h2>
      <div className="cb-grid">
        <div><label htmlFor="mode">Type d’appel</label><select id="mode" className="in" value={f.mode} onChange={x => set({ mode: x.target.value })}><option value="app">Entre utilisateurs Coinvera</option>{d.data.phoneOn && <option value="phone">Vers un téléphone</option>}</select></div>
        {lang('myLang', 'Vous parlez')}{lang('peerLang', 'Votre correspondant parle')}
        <div><label htmlFor="max">Durée maximale</label><select id="max" className="in" value={f.maxMinutes} onChange={x => set({ maxMinutes: Number(x.target.value) })}>{[5, 10, 20, 30, 60].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></div>
        {f.mode === 'phone' && <><div><label htmlFor="myPhone">Votre numéro</label><input id="myPhone" className="in" type="tel" placeholder="+229…" value={f.myPhone} onChange={x => set({ myPhone: x.target.value })} /></div>
          <div><label htmlFor="peerPhone">Numéro du correspondant</label><input id="peerPhone" className="in" type="tel" placeholder="+33…" value={f.peerPhone} onChange={x => set({ peerPhone: x.target.value })} /></div></>}
      </div>
      {f.mode === 'app' && check('Conserver le texte traduit (si votre correspondant l’accepte aussi)', f.history, v => set({ history: v }))}
      {f.mode === 'phone' && <small className="mut">Avant la traduction, chaque personne entend une annonce et appuie sur 1 pour accepter. Appelez uniquement des personnes qui attendent votre appel.</small>}
      {check(AI, f.consent, v => set({ consent: v }))}
      {!q ? <button className="btn" disabled={busy} onClick={askPrice}>Voir le prix</button> : <>
        <div><b>{money(perMin)} par minute</b>{f.mode === 'phone' && <small className="mut"> (dont téléphone {money(q.carrierUnits)})</small>}{packMin > 0 && <><br /><small>{packMin} minute(s) prises sur votre forfait.</small></>}<br /><small className="mut">Montant réservé : {money(reserve)}</small></div>
        <button className="btn p" disabled={busy || !f.consent || f.myLang === f.peerLang} onClick={create}>Lancer</button></>}
    </section>}
    {d.data?.on && <section className="card cb-form"><h2>Forfaits</h2>
      <p>Minutes restantes : <b>{Math.floor((d.data.pack?.seconds ?? 0) / 60)}</b>{d.data.pack?.seconds > 0 && <small className="mut"> jusqu’au {new Date(d.data.pack.expiresAtMs).toLocaleDateString('fr-FR')}</small>}</p>
      <small className="mut">À la minute : {money(d.data.minuteUnits)}. Les forfaits couvrent la traduction ; les minutes de téléphone restent facturées à part.</small>
      {d.data.plans.map((p: any) => <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}><span><b>{p.name}</b><br /><small className="mut">{p.minutes} min · {p.days} jours · {money(p.priceUnits)}</small></span><button className="btn sm" disabled={busy} onClick={() => buy(p)}>Acheter</button></div>)}
    </section>}
    <section className="card cb-form"><h2>Mes appels</h2>{d.data && !d.data.sessions.length && <Empty title="Aucun appel" />}
      {d.data?.sessions.map((s: any) => <Link key={s.id} href={`/dashboard/services/live-translation/${encodeURIComponent(s.id)}`} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8, color: 'inherit' }}>
        <span>{s.myLang} → {s.peerLang} · {s.mode === 'phone' ? 'téléphone' : 'en ligne'}<br /><small className="mut">{new Date(s.createdAtMs).toLocaleString('fr-FR')}{s.usedMinutes !== null ? ` · ${s.usedMinutes} min` : ''}</small></span>
        <span className={'badge ' + (s.status === 'ended' ? 'info' : 'ok')}>{s.status === 'ended' ? 'Terminé' : 'Ouvert'}</span></Link>)}
    </section>
  </div>;
}
