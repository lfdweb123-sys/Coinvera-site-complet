'use client';
import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, MessageSquare, RefreshCw } from 'lucide-react';
import { CopyRow } from '@/components/CopyBtn';
import { api, msg, useData } from '@/lib/client';
import { day, Empty } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import Combo from '@/components/Combo';
import { useConfirm } from '@/components/Confirm';
// Location de numéros SMSPVA à la semaine ou au mois, payée avec le solde disponible. Prix et opérateur sont recalculés côté serveur ; l'erreur réelle de SMSPVA est affichée en cas d'échec.
const usd = (n: number | string | null | undefined) => n == null || n === '' || isNaN(Number(n)) ? '—' : Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const newRef = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/-/g, '').slice(0, 32);
const ST: Record<string, string> = { reserved: 'Achat en cours', review: 'Vérification', active: 'Active', expired: 'Terminée', failed: 'Remboursée' };
const BADGE: Record<string, string> = { reserved: 'warn', review: 'warn', active: 'ok', expired: 'info', failed: 'info' };
const MAX = { week: 4, month: 12 } as const;
const DUR = [{ value: 'week', label: 'À la semaine' }, { value: 'month', label: 'Au mois' }];
const when = (ms: number | null) => ms ? day(new Date(ms).toISOString()) : '—';
const left = (ms: number | null) => { if (!ms) return ''; const d = Math.floor((ms - Date.now()) / 86_400_000); return d < 0 ? 'terminée' : d === 0 ? 'moins d’un jour restant' : `${d} jour${d > 1 ? 's' : ''} restant${d > 1 ? 's' : ''}`; };

function Rental({ r, onChange }: { r: any; onChange: () => void }) {
  const [x, setX] = useState(r), [busy, setBusy] = useState(false), [e, setE] = useState(''), [pe, setPe] = useState(''), [pd, setPd] = useState<'week' | 'month'>('week'), [pc, setPc] = useState(1), [pref, setPref] = useState(newRef), [more, setMore] = useState(false);
  useEffect(() => { setX(r); }, [r]);
  const run = async (fn: () => Promise<any>) => { setE(''); setPe(''); setBusy(true); try { setX(await fn()); onChange(); } catch (z: any) { setE(msg(z)); setPe(z?.providerError ?? ''); } finally { setBusy(false); } };
  return <div className="card stack" style={{ gap: 10 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{x.serviceName} · {x.countryName}</b><span className={`badge ${BADGE[x.status] ?? 'info'}`}>{ST[x.status] ?? x.status}</span></div>
    {x.phone && <CopyRow label="Numéro" value={x.phone} mono />}
    <p className="mut" style={{ margin: 0 }}>{x.dcount} {x.dtype === 'week' ? 'semaine' : 'mois'}{x.dcount > 1 && x.dtype === 'week' ? 's' : ''} · {usd(x.priceUsd)}{x.until ? <> · <CalendarClock size={13} style={{ verticalAlign: -2 }} /> jusqu’au {when(x.until)} ({left(x.until)})</> : null}</p>
    {x.status === 'failed' && <p className="okm" role="status">La location n’a pas abouti. {usd(x.priceUsd)} ont été remis sur votre solde.{x.providerError && <><br />Réponse de SMSPVA : <code style={{ wordBreak: 'break-word' }}>{x.providerError}</code></>}</p>}
    {x.status === 'active' && <>
      {x.messages?.length ? <div className="stack" style={{ gap: 6 }}>{x.messages.slice(0, 5).map((m: any, i: number) => <div key={i} className="card" style={{ padding: 10 }}><span className="mut" style={{ fontSize: 12 }}>{m.sender || 'SMS'}{m.date ? ` · ${when(m.date * (m.date < 1e12 ? 1000 : 1))}` : ''}</span><div style={{ wordBreak: 'break-word' }}>{m.text}</div></div>)}</div> : <p className="mut" style={{ margin: 0 }}>Aucun SMS reçu pour le moment.{x.hasNewSms ? ' Un nouveau SMS est disponible.' : ''}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy} onClick={() => run(() => api(`/api/smspva/rentals/${x.id}?sms=1`))}><MessageSquare size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Actualiser les SMS</button>
        {x.canProlong && <button className="btn" disabled={busy} onClick={() => setMore(v => !v)}><RefreshCw size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Prolonger</button>}
      </div>
      {more && <div className="stack" style={{ gap: 8 }}>
        <Combo label="Durée" value={pd} options={DUR} onChange={v => { setPd(v as any); setPc(1); }} />
        <Combo label="Nombre" value={String(pc)} options={Array.from({ length: MAX[pd] }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} onChange={v => setPc(Number(v))} />
        <button className="btn btn-ctr" disabled={busy} onClick={() => run(async () => { const o = await api(`/api/smspva/rentals/${x.id}/prolong`, { method: 'POST', body: JSON.stringify({ ref: pref, dtype: pd, dcount: pc }) }); setPref(newRef()); setMore(false); return o; })}>{busy ? 'Prolongation…' : 'Confirmer la prolongation (prix calculé par SMSPVA)'}</button>
      </div>}
    </>}
    <Err m={e} />{pe && <p className="mut" role="status" style={{ fontSize: 13, wordBreak: 'break-word' }}>Réponse de SMSPVA : <code>{pe}</code></p>}
  </div>;
}

export default function SmspvaRent({ avail, onTopup, onChange }: { avail: number; onTopup: () => void; onChange: () => void }) {
  const [dtype, setDtype] = useState<'week' | 'month'>('week'), [dcount, setDcount] = useState(1), [country, setCountry] = useState(''), [service, setService] = useState(''), [operator, setOperator] = useState('auto');
  const [ref, setRef] = useState(newRef), [busy, setBusy] = useState(false), [e, setE] = useState(''), [pe, setPe] = useState('');
  const [cty, setCty] = useState<any[] | null>(null), [svc, setSvc] = useState<any[] | null>(null), [ce, setCe] = useState('');
  const ask = useConfirm(); const list = useData('/api/smspva/rentals?page=1&size=30');
  useEffect(() => { let s = false; api('/api/smspva/rentals/catalog').then(r => !s && setCty(r.countries ?? [])).catch(x => !s && setCe(msg(x))); return () => { s = true; }; }, []);
  useEffect(() => { if (!country) { setSvc(null); return; } let s = false; setSvc(null); setCe(''); api(`/api/smspva/rentals/catalog?country=${encodeURIComponent(country)}&dtype=${dtype}&dcount=${dcount}`).then(r => !s && setSvc(r.services ?? [])).catch(x => !s && (setSvc([]), setCe(msg(x)))); return () => { s = true; }; }, [country, dtype, dcount]);
  const cur = useMemo(() => svc?.find(s => s.service === service), [svc, service]);
  const op = operator !== 'auto' ? cur?.operators.find((o: any) => o.name === operator) : cur?.operators[0];
  const price = op?.priceUsd ?? cur?.priceUsd, enough = price != null && avail >= Number(price), ready = !!cur && !!op;
  const buy = async () => { setE(''); setPe(''); setBusy(true); try { await api('/api/smspva/rentals', { method: 'POST', body: JSON.stringify({ ref, country, service, dtype, dcount, ...(operator !== 'auto' ? { operator } : {}) }) }); setRef(newRef()); list.reload(); onChange(); } catch (x: any) { setE(msg(x)); setPe(x?.providerError ?? ''); } finally { setBusy(false); } };
  return <div className="stack" style={{ gap: 16 }}>
    <div className="card stack" style={{ gap: 14 }}>
      <p className="mut" style={{ margin: 0 }}>Louez un <b>numéro dédié</b> à la semaine ou au mois : il reste à vous pendant toute la durée et reçoit tous les SMS du service choisi. Si SMSPVA ne peut pas vous livrer le numéro, vous êtes remboursé aussitôt.</p>
      <Combo label="Durée" value={dtype} options={DUR} onChange={v => { setDtype(v as any); setDcount(1); setService(''); setOperator('auto'); }} />
      <Combo label={dtype === 'week' ? 'Nombre de semaines' : 'Nombre de mois'} value={String(dcount)} options={Array.from({ length: MAX[dtype] }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} onChange={v => { setDcount(Number(v)); setService(''); setOperator('auto'); }} />
      <Combo label="Pays" value={country} options={(cty ?? []).map(c => ({ value: c.code, label: c.name }))} loading={cty === null && !ce} placeholder="Choisir un pays…" emptyText="Aucun pays disponible" onChange={v => { setCountry(v); setService(''); setOperator('auto'); }} />
      {country && <Combo label="Service" value={service} options={(svc ?? []).map(s => ({ value: s.service, label: s.name, hint: `dès ${usd(s.priceUsd)} · ${s.count.toLocaleString('fr-FR')} numéros` }))} loading={svc === null && !ce} placeholder="Choisir un service…" emptyText="Aucun numéro à louer pour ce pays et cette durée" onChange={v => { setService(v); setOperator('auto'); }} />}
      {cur && <Combo label="Opérateur" value={operator} options={[{ value: 'auto', label: 'Le moins cher (recommandé)' }, ...cur.operators.map((o: any) => ({ value: o.name, label: o.name, hint: `${usd(o.priceUsd)} · ${o.count} numéros` }))]} onChange={setOperator} />}
      {ce && <p className="err" role="alert">{ce}</p>}
      {ready && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><span>Prix : <b>{usd(price)}</b> pour {dcount} {dtype === 'week' ? 'semaine' : 'mois'}{dcount > 1 && dtype === 'week' ? 's' : ''}</span>
        {enough ? <button className="btn btn-ctr" disabled={busy} onClick={buy}>{busy ? 'Location en cours…' : 'Louer ce numéro'}</button> : <button className="btn btn-ctr" onClick={onTopup}>Recharger mon solde</button>}</div>}
      {ready && !enough && <p className="err" role="alert">Solde disponible insuffisant pour cette location.</p>}
      <Err m={e} />{pe && <p className="mut" role="status" style={{ fontSize: 13, wordBreak: 'break-word' }}>Réponse de SMSPVA : <code>{pe}</code></p>}
    </div>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><h3 style={{ margin: 0 }}>Mes locations</h3>
      {(list.data?.items ?? []).some((r: any) => r.status === 'failed' && r.refunded) && <button className="btn sm" onClick={async () => { if (!(await ask({ title: 'Effacer l’historique remboursé ?', message: 'Les locations déjà remboursées disparaissent de cette liste. Votre solde ne change pas.' }))) return; try { await api('/api/smspva/history', { method: 'DELETE' }); list.reload(); } catch { /* réessayez */ } }}>Effacer l’historique remboursé</button>}</div>
    {(list.data?.items ?? []).length === 0 ? <Empty title="Aucune location" hint="Vos numéros loués apparaîtront ici avec leurs SMS." /> : <div className="stack" style={{ gap: 12 }}>{(list.data.items as any[]).map(r => <Rental key={r.id} r={r} onChange={list.reload} />)}</div>}
  </div>;
}
