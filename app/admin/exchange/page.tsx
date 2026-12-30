'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { Copy, PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';

export default function AdminExchange() {
  const [k, setK] = useState(0);
  const d = useData(`/api/admin/exchange?k=${k}`);
  const [f, setF] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (d.data && !f) setF({ ...d.data.settings, apiSecret: '' }); }, [d.data, f]);
  if (!f) return <><PageHead title="Échange crypto" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const save = async () => { setE(''); setOk(''); setBusy(true); try { await api('/api/admin/exchange', { method: 'PUT', body: JSON.stringify(f) }); setOk('Réglages enregistrés.'); setF(null); setK(k + 1); } catch (x) { setE(msg(x)); } setBusy(false); };
  const s = d.data?.stats;
  return <div className="stack"><PageHead title="Échange crypto" sub="Compte Transak et ordres." />
    {s && <div className="mn-stats cb-stats"><Stat label="Ordres" value={String(s.count)} /><Stat label="Terminés" value={String(s.completed)} /><Stat label="Votre commission" value={`${s.feesUsd.toFixed(2)} $`} /></div>}
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Transak (production)</h2>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!f.on} onChange={x => setF({ ...f, on: x.target.checked })} /> <span>Activer</span></label>
      <div className="cb-grid"><div><label htmlFor="xk">Clé API</label><input id="xk" className="in" autoComplete="off" value={f.apiKey} onChange={x => setF({ ...f, apiKey: x.target.value })} /></div>
        <div><label htmlFor="xs">Secret API</label><input id="xs" className="in" type="password" autoComplete="off" placeholder={d.data?.hasSecret ? 'Enregistré (laisser vide)' : ''} value={f.apiSecret} onChange={x => setF({ ...f, apiSecret: x.target.value })} /></div></div>
      <p style={{ margin: 0, overflowWrap: 'anywhere' }}>Adresse de notification à coller chez Transak : <b>{d.data?.webhookUrl}</b> <Copy text={d.data?.webhookUrl ?? ''} /></p>
      <p className="mut" style={{ margin: 0 }}>Votre commission se règle dans le tableau de bord Transak (Settings, Fee percentage).</p>
      <button className="btn p" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </section>
    <section className="card cb-form"><h2>Ordres</h2>
      {d.data?.items.map((o: any) => <p key={o.id} style={{ margin: 0, borderTop: '1px solid var(--line)', paddingTop: 8, overflowWrap: 'anywhere' }}>{o.side === 'BUY' ? 'Achat' : 'Vente'} · {o.fiatAmount ?? '—'} {o.fiatCurrency} · {o.cryptoAmount ?? '—'} {o.cryptoCurrency} · {o.status}<br /><small className="mut">{o.user} · {new Date(o.createdAtMs).toLocaleString('fr-FR')} · {o.id}</small></p>)}
      {!d.data?.items.length && <p className="mut">Aucun.</p>}
    </section>
  </div>;
}
