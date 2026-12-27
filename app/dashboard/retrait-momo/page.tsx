'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { day, PageHead, usd } from '@/components/Bits';
import MomoStatus from '@/components/MomoStatus';
import DataTable from '@/components/DataTable';
import { Modal, Nav, Stepper } from '@/components/Wizard';
import WithdrawTabs from '@/components/WithdrawTabs';
const fcfa = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
type M = { id: string; cc: string; country: string; name: string; dial: string };
export default function MomoWithdraw() {
  const bal = useData('/api/balance'); const [page, setPage] = useState(1); const h = useData(`/api/momo-withdrawals?page=${page}&size=10`); const [open, setOpen] = useState(false);
  const d = h.data; const avail = Number(bal.data?.available ?? 0);
  return <div className="stack"><PageHead title="Retrait mobile money" sub="Retirez votre solde sur un numéro mobile money." />
    <WithdrawTabs on="momo" />
    <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}><div><div className="mut">Solde disponible</div><div style={{ font: '800 clamp(32px,4vw,44px) Manrope,Inter,sans-serif', letterSpacing: '-.04em' }}>{bal.loading ? '…' : usd(bal.data?.available)}</div></div>
      <button className="btn p lg" disabled={!d?.enabled} onClick={() => setOpen(true)}><ArrowUpRight size={18} />Retirer</button></div>
    {d && !d.enabled && <p className="mut" role="status">Le retrait mobile money n’est pas disponible pour le moment.</p>}
    {d?.enabled && <AutoSettings methods={d.methods} />}
    <h3 style={{ fontSize: 20 }}>Retraits mobile money</h3>
    <DataTable loading={h.loading} rows={d?.items ?? []} empty="Aucun retrait pour le moment" server={{ total: d?.total ?? 0, page, size: 10, onPage: setPage }} cols={[{ key: 'methodName', label: 'Opérateur', render: (r: any) => `${r.methodName} · ${r.country}` }, { key: 'phone', label: 'Numéro' }, { key: 'amountUnits', label: 'Montant', right: true, num: true, render: (r: any) => usd(r.amountUnits) }, { key: 'local', label: 'Reçu', right: true, num: true, render: (r: any) => fcfa(r.local) }, { key: 'status', label: 'Statut', render: (r: any) => <><MomoStatus s={r.status} />{r.reason && <small className="mut"> {r.reason}</small>}</> }, { key: 'createdAt', label: 'Date', render: (r: any) => day(r.createdAt) }]} />
    {open && d && <Withdraw avail={avail} min={d.min} max={d.max} methods={d.methods} onClose={() => setOpen(false)} onDone={() => { bal.reload(); h.reload(); }} />}</div>;
}
function AutoSettings({ methods }: { methods: M[] }) {
  const s = useData('/api/momo-withdrawals/auto'); const [on, setOn] = useState(false), [mid, setMid] = useState(''), [phone, setPhone] = useState(''), [th, setTh] = useState(50), [ok, setOk] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (s.data) { setOn(s.data.enabled); setMid(s.data.methodId); setPhone(s.data.phone); setTh(s.data.threshold); } }, [s.data]);
  const save = async () => { setOk(''); setErr(''); setBusy(true); try { await api('/api/momo-withdrawals/auto', { method: 'PUT', body: JSON.stringify({ enabled: on, methodId: mid, phone, threshold: th }) }); setOk('Paramètres enregistrés.'); s.reload(); } catch (x) { setErr(msg(x)); } setBusy(false); };
  return <div className="card stack"><h3 style={{ margin: 0, fontSize: 20 }}>Retrait automatique</h3>
    <div className="tg"><div><b>Retraits automatiques</b><div className="mut">Envoie votre solde disponible vers ce numéro lorsque le seuil est atteint. L’activer désactive le retrait automatique crypto.</div></div><button type="button" role="switch" aria-checked={on} aria-label="Retraits automatiques mobile money" className={'sw' + (on ? ' on' : '')} onClick={() => setOn(!on)} /></div>
    <label htmlFor="ao">Opérateur</label><select id="ao" className="in" value={mid} onChange={e => setMid(e.target.value)}><option value="">Choisir…</option>{methods.map(x => <option key={x.id} value={x.id}>{x.country} · {x.name}</option>)}</select>
    <label htmlFor="ap">Numéro mobile money</label><input id="ap" className="in" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9 +]/g, ''))} />
    <label>Seuil de déclenchement (USD)</label><div className="chips">{[50, 100, 250, 500, 1000].map(t => <button type="button" key={t} className={'chip' + (th === t ? ' on' : '')} onClick={() => setTh(t)}>{t} $</button>)}</div>
    <p className="mut" style={{ margin: 0 }}>Après chaque enregistrement, le retrait automatique démarre 24 h plus tard.</p>
    <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}><button type="button" className="btn p" onClick={save} disabled={busy || (on && (!mid || phone.replace(/\D/g, '').length < 8))}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>{ok && <span className="okm" role="status">{ok}</span>}{err && <span className="err" role="alert">{err}</span>}</div></div>;
}
function Withdraw({ avail, min, max, methods, onClose, onDone }: { avail: number; min: number; max: number; methods: M[]; onClose: () => void; onDone: () => void }) {
  const [st, setSt] = useState(0), [amount, setAmount] = useState(''), [cc, setCc] = useState(''), [mid, setMid] = useState(''), [phone, setPhone] = useState(''), [last, setLast] = useState(''), [ck, setCk] = useState(false);
  const [q, setQ] = useState<{ local: number; feeUsd: string } | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(''), [again, setAgain] = useState(0); const rid = useRef('');
  const a = Number(amount.replace(',', '.')) || 0, m = methods.find(x => x.id === mid); const countries = [...new Map(methods.map(x => [x.cc, x.country])).entries()];
  const digits = phone.replace(/\D/g, ''), okAmount = a >= min && a <= max && a <= avail, okDest = !!m && digits.length >= 8;
  useEffect(() => { if (st !== 2) return; let off = false; setQ(null); api(`/api/momo-withdrawals/quote?method=${mid}&amount=${a.toFixed(2)}`).then(r => { if (!off) setQ(r); }).catch(x => { if (!off) setErr(msg(x)); }); return () => { off = true; }; }, [st, mid, a, again]);
  async function go() {
    if (!q) return; setErr(''); setBusy(true); rid.current ||= crypto.randomUUID();
    try { const r = await api('/api/momo-withdrawals', { method: 'POST', body: JSON.stringify({ methodId: mid, phone: digits, amount: a, requestId: rid.current, minLocal: q.local }) }); setDone(r.status); onDone(); }
    catch (x: any) { setErr(msg(x)); const s = x?.status; if (s && s < 500) { rid.current = ''; setAgain(n => n + 1); } onDone(); }   // réponse perdue : même identifiant, donc jamais de double retrait
    setBusy(false);
  }
  const can = !!q && ck && last === digits.slice(-4) && !busy;
  return <Modal title="Retrait mobile money" onClose={onClose}><Stepper steps={['Montant', 'Numéro', 'Confirmation', 'Terminé']} cur={done ? 3 : st} /><div className="sbody">
    {done ? <div className="empty"><b>{done === 'completed' ? 'Retrait envoyé' : done === 'failed' ? 'Retrait refusé' : 'Demande enregistrée'}</b>{done === 'completed' ? 'L’argent a été envoyé sur votre numéro.' : done === 'failed' ? 'Le montant est revenu sur votre solde.' : 'Suivez son statut dans « Retraits mobile money ».'}<div style={{ marginTop: 16 }}><button className="btn p" onClick={onClose}>Fermer</button></div></div> : <>
      {st === 0 && <><div className="kv"><div>Solde disponible <b style={{ color: 'var(--ok)' }}>{usd(avail)}</b></div></div>
        <label htmlFor="ma">Montant à retirer (USD)</label><input id="ma" className="in" inputMode="decimal" autoFocus value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.,]/g, '').replace(/([.,]\d{2}).*$/, '$1'))} placeholder="0,00" />
        <p className="mut" style={{ margin: 0 }}>De {min} à {max} USD.</p>{amount !== '' && !okAmount && <p className="err" role="alert">{a > avail ? 'Montant supérieur à votre solde disponible.' : 'Montant hors des limites.'}</p>}</>}
      {st === 1 && <><label htmlFor="mc">Pays</label><select id="mc" className="in" value={cc} onChange={e => { setCc(e.target.value); setMid(''); }}><option value="">Choisir…</option>{countries.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        {cc && <><label htmlFor="mo">Opérateur</label><select id="mo" className="in" value={mid} onChange={e => setMid(e.target.value)}><option value="">Choisir…</option>{methods.filter(x => x.cc === cc).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></>}
        {m && <><label htmlFor="mp">Numéro mobile money</label><input id="mp" className="in" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^0-9 +]/g, ''))} placeholder={`Indicatif +${m.dial} facultatif`} /></>}</>}
      {st === 2 && <><div className="kv"><div>Montant débité <b>{usd(a)}</b></div><div>Frais <b>{q ? usd(q.feeUsd) : '…'}</b></div><div className="tot">Vous recevez <b style={{ color: 'var(--ok)' }}>{q ? fcfa(q.local) : '…'}</b></div><div>Opérateur <b>{m?.name} · {m?.country}</b></div><div>Numéro <b>{phone}</b></div></div>
        <label htmlFor="ml">Saisissez les 4 derniers chiffres du numéro</label><input id="ml" className="in" inputMode="numeric" value={last} onChange={e => setLast(e.target.value.replace(/\D/g, '').slice(0, 4))} autoComplete="off" />
        <label style={{ display: 'flex', gap: 10, fontWeight: 400, alignItems: 'flex-start' }}><input type="checkbox" checked={ck} onChange={e => setCk(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18 }} /><span>J’ai vérifié le numéro : un envoi au mauvais numéro ne peut pas être annulé.</span></label>
        {err && <p className="err" role="alert">{err}</p>}</>}</>}
  </div>{!done && (st === 0 ? <Nav onNext={() => setSt(1)} disabled={!okAmount} /> : st === 1 ? <Nav onBack={() => setSt(0)} onNext={() => { setErr(''); setLast(''); setSt(2); }} disabled={!okDest} /> : <Nav onBack={() => setSt(1)} onNext={go} disabled={!can} busy={busy} last next={busy ? 'Envoi…' : 'Retirer les fonds'} />)}</Modal>;
}
