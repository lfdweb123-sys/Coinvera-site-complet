'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead, RoundAction } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';
import { useConfirm } from '@/components/Confirm';
import { KeyRound } from 'lucide-react';

const Terms = ({ on, set }: { on: boolean; set: (v: boolean) => void }) => <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={on} onChange={x => set(x.target.checked)} /> <span>J’utiliserai ce service légalement : ni fraude, ni spam, ni attaque, ni contournement illicite.</span></label>;
const Done = ({ s }: { s: any }) => <div className={s.status === 'failed' ? 'err' : 'okm'} role="status"><b>{s.status === 'active' ? 'Abonnement activé.' : s.status === 'failed' ? 'Commande échouée : vous n’avez pas été débité.' : 'Commande en cours de traitement.'}</b>{s.status !== 'failed' && <><br /><Link href="/dashboard/services/subscriptions">Voir mes abonnements</Link></>}</div>;
const head = (title: string, sub: string) => <PageHead title={title} sub={sub}><RoundAction icon={KeyRound} label="abonnements" href="/dashboard/services/subscriptions" /></PageHead>;

export function VpnShop() {
  const d = useData('/api/subs?view=vpn'), confirm = useConfirm();
  const [terms, setTerms] = useState(false), [req, setReq] = useState(newId), [done, setDone] = useState<any>(null), [e, setE] = useState(''), [busy, setBusy] = useState(false);
  const pay = async (p: any) => {
    setE(''); setDone(null);
    if (!terms) return setE(msg({ message: 'subs_terms_required' }));
    if (!(await confirm({ title: `VPN ${p.months} mois ?`, message: `${money(p.priceUnits)} seront pris sur votre solde.`, confirmLabel: 'Payer' }))) return;
    setBusy(true);
    try { setDone(await api('/api/subs', { method: 'POST', body: JSON.stringify({ action: 'buy', kind: 'vpn', months: p.months, termsAccepted: true, requestId: req, maxUnits: p.priceUnits }) })); setReq(newId()); }
    catch (x: any) { setE(msg(x)); if (x?.status && x.status < 500) setReq(newId()); if (x?.message === 'price_changed') d.reload(); }
    setBusy(false);
  };
  return <div className="stack">{head('VPN', 'Abonnement VPN payé avec votre solde.')}
    <section className="card cb-form"><Err m={e || d.error} />{done && <Done s={done} />}
      {d.data && !d.data.enabled && <Empty title="Ce service n’est pas encore activé." />}
      {d.data?.enabled && <>{d.data.features.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{d.data.features.map((f: string) => <li key={f}>{f}</li>)}</ul>}
        <p className="mut" style={{ margin: 0 }}>Solde disponible : {money(d.data.availableUnits)}</p>
        <Terms on={terms} set={setTerms} />
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))' }}>{d.data.plans.map((p: any) => <div key={p.months} className="card" style={{ display: 'grid', gap: 6 }}><b>{p.months} mois</b><span>{money(p.priceUnits)}</span><button className="btn p sm" disabled={busy || p.priceUnits > d.data.availableUnits} onClick={() => pay(p)}>Choisir</button></div>)}</div></>}
    </section></div>;
}

export function IpShop() {
  const d = useData('/api/subs?view=ip');
  const [f, setF] = useState<any>({}), [q, setQ] = useState<any>(null), [terms, setTerms] = useState(false), [req, setReq] = useState(newId), [done, setDone] = useState<any>(null), [e, setE] = useState(''), [busy, setBusy] = useState(false);
  const offers: any[] = d.data?.offers ?? [], offer = offers.find(o => o.id === f.productId) ?? (offers.length === 1 ? offers[0] : null);
  const set = (patch: any) => { setF({ ...f, ...patch }); setQ(null); setDone(null); setE(''); setReq(newId()); };
  const sel = offer && { productId: offer.id, planId: f.planId, locationId: f.locationId };
  const answers = f.answers ?? {};
  const ready = !!(sel?.planId && sel?.locationId) && offer.questions.every((x: any) => !x.required || answers[x.id]?.trim());
  const quote = async () => { setE(''); setBusy(true); try { setQ(await api('/api/subs', { method: 'POST', body: JSON.stringify({ action: 'quote', kind: 'ip', ...sel }) })); } catch (x) { setE(msg(x)); } setBusy(false); };
  const pay = async () => {
    setE(''); setBusy(true);
    try { setDone(await api('/api/subs', { method: 'POST', body: JSON.stringify({ action: 'buy', kind: 'ip', ...sel, answers, termsAccepted: terms, requestId: req, maxUnits: q.priceUnits }) })); setQ(null); setReq(newId()); }
    catch (x: any) { setE(msg(x)); if (x?.status && x.status < 500) setReq(newId()); if (x?.message === 'price_changed') setQ(null); }
    setBusy(false);
  };
  const pick = (id: string, label: string, list: any[], key: string) => <div><label htmlFor={id}>{label}</label><select id={id} className="in" value={f[key] ?? ''} onChange={x => set({ [key]: Number(x.target.value) || undefined })}><option value="">Choisir</option>{list.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>;
  return <div className="stack">{head('IP fixes dédiées', 'Une adresse IP de fournisseur d’accès, réservée à vous seul, utilisée comme proxy.')}
    <section className="card cb-form"><Err m={e || d.error} />{done && <Done s={done} />}
      <p className="mut" style={{ margin: 0 }}>Il s’agit d’une IP fixe ISP (proxy), et non d’une IP VPN : elle se configure dans votre navigateur ou votre application. L’IP VPN dédiée n’est pas encore proposée.</p>
      {d.data && !d.data.enabled && <Empty title="Ce service n’est pas encore activé." />}
      {d.data?.enabled && !offers.length && <Empty title="Aucune adresse disponible pour le moment." />}
      {offers.length > 1 && pick('ip-p', 'Offre', offers, 'productId')}
      {offer && <>{pick('ip-l', 'Pays ou région', offer.locations, 'locationId')}{pick('ip-d', 'Durée', offer.plans, 'planId')}
        {offer.questions.map((x: any) => <div key={x.id}><label htmlFor={`q${x.id}`}>{x.text}{x.required ? '' : ' (facultatif)'}</label><input id={`q${x.id}`} className="in" maxLength={200} value={answers[x.id] ?? ''} onChange={v => set({ answers: { ...answers, [x.id]: v.target.value } })} /></div>)}
        <Terms on={terms} set={setTerms} />
        {!q && <button className="btn p" disabled={busy || !ready} onClick={quote}>{busy ? 'Patientez…' : 'Voir le prix'}</button>}
        {q && <><p style={{ margin: 0 }}><b>Total : {money(q.priceUnits)}</b> · solde disponible : {money(d.data.availableUnits)}</p>
          <button className="btn p" disabled={busy || !terms || q.priceUnits > d.data.availableUnits} onClick={pay}>{busy ? 'Paiement…' : 'Payer'}</button></>}</>}
    </section></div>;
}
