'use client';
import { useMemo, useState } from 'react';
import { CalendarClock, CreditCard, Download, Lock, LockOpen, ShieldCheck, Unlock } from 'lucide-react';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { Empty, PageHead, RoundAction, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import TopupModal from '@/components/TopupModal';
// Compte bloqué : on dépose (crypto ou mobile money) un montant qui reste bloqué jusqu'à une date choisie. La date est définitive dès la création ; le dépôt est daté de son vrai paiement.
const usd = (n: number | string) => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFr = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const dateTimeFr = (ms: number) => new Date(ms).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
const left = (ms: number) => { const d = Math.ceil((ms - Date.now()) / 86_400_000); return d <= 0 ? 'échéance atteinte' : d === 1 ? 'dans 1 jour' : d < 60 ? `dans ${d} jours` : d < 730 ? `dans ${Math.round(d / 30)} mois` : `dans ${Math.round(d / 365)} ans`; };
const BADGE: Record<string, [string, string]> = { awaiting: ['warn', 'En attente de paiement'], locked: ['info', 'Bloqué'], released: ['ok', 'Débloqué'] };
const VIA: Record<string, string> = { crypto: 'Crypto', mobile_money: 'Mobile money' };
export default function CompteBloque() {
  const d = useData('/api/vault'), items: any[] = d.data?.items ?? [];
  const min = useMemo(() => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), []);
  const [name, setName] = useState(''), [amount, setAmount] = useState(''), [date, setDate] = useState(''), [ok, setOk] = useState(false), [e, setE] = useState(''), [busy, setBusy] = useState(false), [pay, setPay] = useState<{ id: string; amount: string } | null>(null), [row, setRow] = useState('');
  const lo = d.data?.min ?? 5, hi = d.data?.max ?? 10000, amountOk = /^\d{1,6}(\.\d{1,2})?$/.test(amount) && Number(amount) >= lo && Number(amount) <= hi;
  const ready = name.trim().length >= 2 && amountOk && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= min && ok;
  const create = async () => { setE(''); setBusy(true); try { const r = await api('/api/vault', { method: 'POST', body: JSON.stringify({ name: name.trim(), amount: Number(amount).toFixed(2), date }) }); setPay({ id: r.id, amount: r.amount }); setName(''); setAmount(''); setDate(''); setOk(false); d.reload?.(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const act = async (id: string, f: () => Promise<unknown>) => { setE(''); setRow(id); try { await f(); } catch (x) { setE(msg(x)); } setRow(''); d.reload?.(); };
  return <div className="stack"><PageHead title="Compte bloqué" sub="Bloquez de l’argent jusqu’à une date que vous choisissez. Une fois le dépôt créé, la date de déblocage ne peut plus être modifiée." />
    <div className="mn-stats cb-stats"><Stat icon={Lock} label="Total bloqué" value={usd(d.data?.lockedUsd ?? 0)} /><Stat icon={ShieldCheck} label="Dépôts bloqués" value={String(d.data?.count ?? 0)} /><Stat icon={CalendarClock} label="Prochain déblocage" value={d.data?.next ? dateFr(d.data.next) : '—'} /></div>
    <section className="card cb-form" aria-labelledby="cb-t"><h2 id="cb-t">Nouveau dépôt bloqué</h2>
      <div className="cb-grid">
        <div><label htmlFor="cb-n">Nom du déposant</label><input id="cb-n" className="in" autoComplete="off" maxLength={80} value={name} onChange={x => setName(x.target.value)} placeholder="Nom et prénom ou raison sociale" /><small className="mut">Il figurera sur votre reçu PDF.</small></div>
        <div><label htmlFor="cb-a">Montant à bloquer (USD)</label><input id="cb-a" className="in" inputMode="decimal" value={amount} onChange={x => setAmount(x.target.value)} placeholder={`Entre ${lo} et ${hi}`} /><small className="mut">Entre {usd(lo)} et {usd(hi)}.</small></div>
        <div><label htmlFor="cb-d">Date de déblocage</label><input id="cb-d" className="in" type="date" min={min} value={date} onChange={x => setDate(x.target.value)} /><small className="mut">À partir du {dateFr(Date.parse(min + 'T00:00:00Z'))}. Le déblocage a lieu à 00:00 UTC.</small></div>
      </div>
      <label className="cb-ok"><input type="checkbox" checked={ok} onChange={x => setOk(x.target.checked)} /><span>Je comprends que <b>la date de déblocage est définitive</b> : je ne pourrai ni la modifier ni récupérer cet argent avant.</span></label>
      <Err m={e} /><button className="btn p" disabled={!ready || busy} onClick={create}><CreditCard size={18} aria-hidden /> {busy ? 'Création…' : 'Continuer vers le paiement'}</button>
      <p className="mut" style={{ margin: 0, fontSize: 13 }}>Paiement en crypto ou en mobile money (FeexPay). La date du dépôt est celle du paiement réel. À l’échéance, le montant est ajouté automatiquement à votre solde disponible.</p></section>
    <h2 style={{ margin: '8px 0 0' }}>Mes dépôts</h2>
    {d.loading ? <div className="mn-grid">{[0, 1, 2].map(i => <div key={i} className="card skel" style={{ height: 160 }} />)}</div>
      : !items.length ? <div className="card"><Empty title="Aucun dépôt bloqué" hint="Vos dépôts bloqués apparaîtront ici, avec leur date de déblocage et leur reçu." /></div>
      : <div className="mn-grid">{items.map(o => { const [cls, label] = BADGE[o.status] ?? ['info', o.status]; return <article key={o.id} className="card mn-card cb-card">
        <header><span className="mn-type">{o.status === 'released' ? <LockOpen size={15} aria-hidden /> : <Lock size={15} aria-hidden />} Compte bloqué</span><span className={`badge ${cls}`}>{label}</span></header>
        <h3>{usd(o.amount)}</h3><div className="cb-name">{o.depositorName}</div>
        <dl className="cb-dl"><div><dt>Déblocage</dt><dd>{dateFr(o.unlockAt)}{o.status === 'locked' && <small className="mut"> · {left(o.unlockAt)}</small>}</dd></div>
          {o.paidAt && <div><dt>Déposé le</dt><dd>{dateTimeFr(o.paidAt)}</dd></div>}{o.via && <div><dt>Paiement</dt><dd>{VIA[o.via] ?? o.via}</dd></div>}{o.releasedAt && <div><dt>Débloqué le</dt><dd>{dateTimeFr(o.releasedAt)}</dd></div>}</dl>
        <div className="cb-act">
          {o.status === 'awaiting' && <RoundAction icon={CreditCard} label="payer" primary onClick={() => setPay({ id: o.id, amount: o.amount })} />}
          {o.canRelease && <RoundAction icon={Unlock} label={row === o.id ? '…' : 'récupérer'} primary disabled={row === o.id} onClick={() => act(o.id, () => api(`/api/vault/${o.id}`, { method: 'POST' }))} />}
          {o.receipt && <RoundAction icon={Download} label="reçu pdf" disabled={row === o.id} onClick={() => act(o.id, () => downloadFile(`/api/vault/${o.id}/receipt`))} />}
        </div></article>; })}</div>}
    {pay && <TopupModal vault={pay} onClose={() => setPay(null)} onDone={() => d.reload?.()} />}</div>;
}
