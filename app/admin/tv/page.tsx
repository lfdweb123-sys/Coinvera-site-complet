'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money } from '@/components/comms/Messaging';
import { TvState, TV_STATUS } from '@/components/tv/Orders';
import { tvCountries } from '@/lib/tv/countries';

export default function AdminTv() {
  const [status, setStatus] = useState(''), [q, setQ] = useState(''), [k, setK] = useState(0);
  const d = useData(`/api/admin/tv?status=${status}&q=${encodeURIComponent(q)}&k=${k}`);
  const confirm = useConfirm(), countries = useMemo(tvCountries, []);
  const [f, setF] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [cc, setCc] = useState(''), [cat, setCat] = useState<any>(null), [find, setFind] = useState('');
  useEffect(() => { if (d.data && !f) setF({ ...d.data.settings, reloadlySecret: '', budpaySecret: '' }); }, [d.data, f]);
  const loadCat = async (code: string) => { setCc(code); setCat(null); setE(''); if (!code) return; try { setCat(await api(`/api/admin/tv?country=${code}`)); } catch (x) { setE(msg(x)); } };
  if (!f) return <><PageHead title="TV et cartes cadeaux" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (key: string, v: any) => setF({ ...f, [key]: v });
  const txt = (key: string, label: string, type = 'text', ph = '') => <div><label htmlFor={key}>{label}</label><input id={key} className="in" type={type} autoComplete="off" placeholder={ph} value={f[key] ?? ''} onChange={x => set(key, x.target.value)} /></div>;
  const num = (key: string, label: string, scale = 1) => <div><label htmlFor={key}>{label}</label><input id={key} className="in" type="number" step="any" value={f[key] === '' ? '' : f[key] / scale} onChange={x => set(key, x.target.value === '' ? '' : Math.round(Number(x.target.value) * scale * 100) / 100)} /></div>;
  const box = (key: string, label: string) => <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!f[key]} onChange={x => set(key, x.target.checked)} /> <span>{label}</span></label>;
  const save = async () => {
    setE(''); setOk(''); setBusy(true);
    const b: any = {}; for (const key of ['reloadlyOn', 'reloadlyId', 'reloadlySecret', 'budpayOn', 'budpaySecret', 'budpayPublic', 'marginBps', 'minMarginUsd']) b[key] = f[key];
    try { await api('/api/admin/tv', { method: 'PUT', body: JSON.stringify(b) }); setOk('Réglages enregistrés.'); setF(null); setK(k + 1); } catch (x) { setE(msg(x)); }
    setBusy(false);
  };
  const act = async (id: string, action: 'check' | 'confirm' | 'refund') => {
    if (action !== 'check' && !(await confirm({ title: action === 'refund' ? 'Rembourser ?' : 'Confirmer la réussite ?', message: 'Vérifiez d’abord l’état de cette commande chez le fournisseur.', confirmLabel: action === 'refund' ? 'Rembourser' : 'Confirmer', danger: action === 'refund' }))) return;
    setE(''); try { await api('/api/admin/tv', { method: 'POST', body: JSON.stringify({ action, id }) }); setK(k + 1); } catch (x) { setE(msg(x)); }
  };
  const toggle = async (source: string, id: string, off: boolean) => { setE(''); try { await api('/api/admin/tv', { method: 'POST', body: JSON.stringify({ action: 'toggle', source, id, country: cc, off }) }); setK(k + 1); setF(null); await loadCat(cc); } catch (x) { setE(msg(x)); } };
  const s = d.data?.stats, closed = (f.off ?? []).includes(`*:*:${cc}`);
  const rows = cat ? [...cat.operators.map((o: any) => ({ ...o, label: o.name })), ...cat.gifts.map((g: any) => ({ source: 'g', id: g.id, off: g.off, label: g.name }))].filter((x: any) => x.label.toLowerCase().includes(find.toLowerCase())).slice(0, 80) : [];
  return <div className="stack"><PageHead title="TV et cartes cadeaux" sub="Comptes fournisseurs, marge, activation et commandes." />
    {s && <div className="mn-stats cb-stats"><Stat label="Commandes" value={String(s.count)} /><Stat label="Réussies" value={String(s.successful)} /><Stat label="En attente" value={String(s.open)} /><Stat label="Échouées" value={String(s.failed)} /><Stat label="Remboursées" value={String(s.refunded)} /><Stat label="Volume" value={money(s.volume)} /><Stat label="Revenu" value={money(s.revenue)} /><Stat label="Frais fournisseurs" value={money(s.providerFees)} /></div>}
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Reloadly (cartes cadeaux et factures TV)</h2>
      {d.data?.balances?.reloadly && <p className="mut">Solde : {d.data.balances.reloadly}</p>}
      {box('reloadlyOn', 'Activer')}
      <div className="cb-grid">{txt('reloadlyId', 'Client ID (production)')}{txt('reloadlySecret', 'Client secret (production)', 'password', d.data?.hasReloadlySecret ? 'Enregistré (laisser vide)' : '')}</div>
    </section>
    <section className="card cb-form"><h2>BudPay (TV au Nigeria)</h2>
      {box('budpayOn', 'Activer')}
      <div className="cb-grid">{txt('budpaySecret', 'Clé secrète (production)', 'password', d.data?.hasBudpaySecret ? 'Enregistrée (laisser vide)' : '')}{txt('budpayPublic', 'Clé publique')}</div>
    </section>
    <section className="card cb-form"><h2>Marge</h2>
      <div className="cb-grid">{num('marginBps', 'Marge (%)', 100)}{num('minMarginUsd', 'Marge minimale par commande ($)')}</div>
      <button className="btn p" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </section>
    <section className="card cb-form"><h2>Activation par pays</h2>
      <select className="in" aria-label="Pays" value={cc} onChange={x => loadCat(x.target.value)}><option value="">Choisir un pays</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
      {cc && <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={!closed} onChange={x => toggle('*', '*', !x.target.checked)} /> <span>Pays ouvert</span></label>}
      {cat && <>{cat.error && <p className="mut">{cat.error}</p>}<input className="in" aria-label="Filtrer" placeholder="Filtrer" value={find} onChange={x => setFind(x.target.value)} />
        {rows.map((r: any) => <label key={r.source + r.id} style={{ display: 'flex', gap: 8, margin: 0 }}><input type="checkbox" checked={!(f.off ?? []).includes(`${r.source}:${r.id}:${cc}`)} onChange={x => toggle(r.source, r.id, !x.target.checked)} /> <span>{r.label}</span></label>)}
        {!rows.length && <p className="mut">Aucune offre.</p>}</>}
    </section>
    <section className="card cb-form"><h2>Commandes</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="in" style={{ flex: 1, minWidth: 180 }} aria-label="Rechercher" placeholder="Rechercher" value={q} onChange={x => setQ(x.target.value)} />
        <select className="in" style={{ width: 180 }} aria-label="Statut" value={status} onChange={x => setStatus(x.target.value)}><option value="">Tous les statuts</option><option value="open">À suivre</option>{Object.entries(TV_STATUS).map(([v, [, t]]) => <option key={v} value={v}>{t}</option>)}</select></div>
      {d.data?.orders.map((o: any) => <div key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{o.title}{o.bouquet ? ' · ' + o.bouquet : ''} · {o.country}</b><TvState s={o.status} /></div>
        <small className="mut" style={{ overflowWrap: 'anywhere' }}>{o.user} · {o.provider} · {o.subscriber || 'carte'} · {new Date(o.createdAtMs).toLocaleString('fr-FR')} · {o.id}</small>
        <span>{o.localAmount} {o.localCurrency} · payé {money(o.priceUnits)} · coût {money(o.costUnits)} · marge {money(o.feeUnits)}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['pending', 'processing', 'awaiting_delivery'].includes(o.status) && <button className="btn sm" onClick={() => act(o.id, 'check')}>Relire</button>}
          {['pending', 'processing'].includes(o.status) && <button className="btn sm" onClick={() => act(o.id, 'confirm')}>Confirmer</button>}
          {!['failed', 'refunded'].includes(o.status) && <button className="btn sm d" onClick={() => act(o.id, 'refund')}>Rembourser</button>}
        </div></div>)}
      {!d.data?.orders.length && <p className="mut">Aucune.</p>}
    </section>
    <section className="card cb-form"><h2>Erreurs des fournisseurs</h2>
      {d.data?.errors.map((x: any) => <p key={x.id} style={{ margin: 0, overflowWrap: 'anywhere' }}><small>{new Date(x.createdAtMs).toLocaleString('fr-FR')} · {x.provider} · {x.error} · {x.id}</small></p>)}
      {!d.data?.errors.length && <p className="mut">Aucune.</p>}
    </section>
  </div>;
}
