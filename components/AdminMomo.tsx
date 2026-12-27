'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { day, usd } from '@/components/Bits';
import MomoStatus from '@/components/MomoStatus';
import DataTable from '@/components/DataTable';
import { useConfirm } from '@/components/Confirm';
const F: [string, string][] = [['marginBps', 'Votre commission (100 = 1 %, minimum 100)'], ['fixedUsd', 'Frais fixes (USD)'], ['feeBps', 'Frais de payout FeexPay (100 = 1 %) : saisissez le taux réel de votre compte'], ['bufferBps', 'Coussin de change (100 = 1 %)'], ['minUsd', 'Retrait minimum (USD)'], ['maxUsd', 'Retrait maximum (USD)']];
const OPEN = ['pending_admin', 'needs_review', 'queued'];
export default function AdminMomo() {
  const { data, loading, reload } = useData('/api/admin/momo-withdrawals'); const ask = useConfirm(); const [v, setV] = useState<any>(null), [note, setNote] = useState<Record<string, string>>({}), [m, setM] = useState(''), [ok, setOk] = useState('');
  useEffect(() => { if (data?.settings) setV(data.settings); }, [data]);
  const act = async (id: string, action: string, title?: string) => { setM(''); setOk(''); if (title && !(await ask({ title, message: action === 'send' ? 'FeexPay va envoyer l’argent sur ce numéro.' : action === 'paid' ? 'Confirmez que vous avez bien envoyé l’argent vous-même.' : 'Le montant sera remis sur le solde de l’utilisateur.' }))) return; try { await api('/api/admin/momo-withdrawals', { method: 'POST', body: JSON.stringify({ id, action, note: note[id]?.trim() || undefined }) }); } catch (x) { setM(msg(x)); } reload(); };
  const save = async () => { setM(''); setOk(''); try { await api('/api/admin/momo-withdrawals', { method: 'PUT', body: JSON.stringify({ enabled: !!v.enabled, mode: v.mode, ...Object.fromEntries(F.map(([k]) => [k, Number(String(v[k]).replace(',', '.'))])) }) }); setOk('Réglages enregistrés.'); reload(); } catch (x) { setM(msg(x)); } };
  const items: any[] = data?.items ?? []; const open = items.filter(x => [...OPEN, 'processing', 'sending'].includes(x.status));
  return <div className="stack"><h2 style={{ margin: 0 }}>Retraits mobile money</h2>
    {data && !data.configured && <p className="err" role="alert">FeexPay n’est pas configuré : l’envoi automatique est impossible (FEEXPAY_API_KEY et FEEXPAY_SHOP_ID).</p>}
    {m && <p className="err" role="alert">{m}</p>}
    {v && <form className="card stack" onSubmit={e => { e.preventDefault(); save(); }}>
      <label><input type="checkbox" checked={!!v.enabled} onChange={e => setV({ ...v, enabled: e.target.checked })} /> Retrait mobile money activé</label>
      <label htmlFor="mmode">Traitement</label><select id="mmode" className="in" value={v.mode} onChange={e => setV({ ...v, mode: e.target.value })}><option value="manual">Manuel : je valide chaque retrait</option><option value="auto">Automatique : envoi immédiat par FeexPay</option></select>
      {F.map(([k, l]) => <div key={k}><label htmlFor={'mm' + k}>{l}</label><input id={'mm' + k} className="in" inputMode="decimal" value={v[k] ?? ''} onChange={e => setV({ ...v, [k]: e.target.value })} /></div>)}
      {ok && <p className="okm" role="status">{ok}</p>}<button className="btn p">Enregistrer</button></form>}
    {!!open.length && <div className="card stack"><h3 style={{ margin: 0 }}>À traiter ({open.length})</h3>
      {open.map(x => <div key={x.id} className="card flat stack" style={{ borderColor: 'var(--line)' }}>
        <div className="kv"><div><MomoStatus s={x.status} /> · <b>{x.methodName} · {x.country}</b> · {day(new Date(x.createdAt).toISOString())} · <small>utilisateur <code>{x.merchantId}</code></small></div><div>Numéro <b>{x.phone}</b> · <b>à envoyer : {x.local} FCFA</b> · débité {usd(x.amountUsd)} · votre commission {usd(x.feeUsd)}</div>{x.note && <div className="mut">{x.note}</div>}</div>
        {OPEN.includes(x.status) && <><input className="in" placeholder="Référence (si payé vous-même) ou motif du refus" aria-label="Référence ou motif" value={note[x.id] ?? ''} onChange={e => setNote({ ...note, [x.id]: e.target.value })} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{x.status === 'pending_admin' && <button className="btn p" onClick={() => act(x.id, 'send', 'Envoyer par FeexPay ?')}>Envoyer par FeexPay</button>}<button className="btn" onClick={() => act(x.id, 'paid', 'Marquer comme payé ?')}>Payé</button><button className="btn" disabled={(note[x.id] ?? '').trim().length < 3} onClick={() => act(x.id, 'reject', 'Refuser ce retrait ?')}>Refuser</button></div></>}
        {x.reference && ['processing', 'needs_review', 'sending'].includes(x.status) && <button className="btn sm" onClick={() => act(x.id, 'check')}>Actualiser</button>}</div>)}</div>}
    <DataTable loading={loading} rows={items} empty="Aucun retrait mobile money" cols={[{ key: 'methodName', label: 'Opérateur', render: (x: any) => `${x.methodName} · ${x.country}` }, { key: 'phone', label: 'Numéro' }, { key: 'local', label: 'Envoyé (FCFA)', right: true, num: true }, { key: 'status', label: 'Statut', render: (x: any) => <MomoStatus s={x.status} /> }, { key: 'createdAt', label: 'Date', render: (x: any) => day(new Date(x.createdAt).toISOString()) }]} /></div>;
}
