'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money } from '@/components/comms/Messaging';
import { SubState } from '@/components/subs/Mine';

export default function AdminSubs() {
  const [k, setK] = useState(0);
  const d = useData(`/api/admin/subs?k=${k}`), confirm = useConfirm();
  const [f, setF] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (d.data && !f) setF({ ...d.data.settings, vpnKey: '', ipToken: '' }); }, [d.data, f]);
  if (!f) return <><PageHead title="VPN et IP" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (key: string, v: any) => setF({ ...f, [key]: v });
  const txt = (key: string, label: string, type = 'text', ph = '') => <div><label htmlFor={key}>{label}</label><input id={key} className="in" type={type} autoComplete="off" placeholder={ph} value={f[key] ?? ''} onChange={x => set(key, x.target.value)} /></div>;
  const area = (key: string, label: string) => <div><label htmlFor={key}>{label}</label><textarea id={key} className="in" rows={3} value={f[key] ?? ''} onChange={x => set(key, x.target.value)} /></div>;
  const num = (key: string, label: string, scale = 1) => <div><label htmlFor={key}>{label}</label><input id={key} className="in" type="number" step="any" value={f[key] === '' ? '' : f[key] / scale} onChange={x => set(key, x.target.value === '' ? '' : Math.round(Number(x.target.value) * scale * 100) / 100)} /></div>;
  const box = (key: string, label: string) => <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!f[key]} onChange={x => set(key, x.target.checked)} /> <span>{label}</span></label>;
  const save = async () => {
    setE(''); setOk(''); setBusy(true);
    const b: any = {}; for (const key of ['vpnOn', 'vpnKey', 'vpnGroupId', 'vpnMonthlyUsd', 'vpnAppUrl', 'vpnGuide', 'vpnFeatures', 'ipOn', 'ipToken', 'marginBps', 'minMarginUsd']) b[key] = f[key];
    try { await api('/api/admin/subs', { method: 'PUT', body: JSON.stringify(b) }); setOk('Réglages enregistrés.'); setF(null); setK(k + 1); } catch (x) { setE(msg(x)); }
    setBusy(false);
  };
  const act = async (id: string, action: 'check' | 'confirm' | 'refund' | 'revoke') => {
    const label = { check: '', confirm: 'Confirmer', refund: 'Rembourser', revoke: 'Révoquer' }[action];
    if (label && !(await confirm({ title: `${label} ?`, message: 'Vérifiez d’abord l’état chez le fournisseur.', confirmLabel: label, danger: action !== 'confirm' }))) return;
    setE(''); try { await api('/api/admin/subs', { method: 'POST', body: JSON.stringify({ action, id }) }); setK(k + 1); } catch (x) { setE(msg(x)); }
  };
  const s = d.data?.stats;
  return <div className="stack"><PageHead title="VPN et IP" sub="Comptes fournisseurs, prix et abonnements." />
    {s && <div className="mn-stats cb-stats"><Stat label="Actifs" value={String(s.active)} /><Stat label="En attente" value={String(s.open)} /><Stat label="Volume" value={money(s.volume)} /><Stat label="Revenu" value={money(s.revenue)} /></div>}
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>WLVPN (abonnements VPN)</h2>
      <p className="mut">{d.data?.ready.vpn ? 'En vente.' : 'En vente seulement avec la clé, le groupe, le coût mensuel et le lien de l’application.'}</p>
      {box('vpnOn', 'Activer')}
      <div className="cb-grid">{txt('vpnKey', 'Clé API revendeur (v2)', 'password', d.data?.hasVpnKey ? 'Enregistrée (laisser vide)' : '')}{txt('vpnGroupId', 'Group ID')}{num('vpnMonthlyUsd', 'Coût mensuel par compte selon votre contrat ($)')}{txt('vpnAppUrl', 'Lien de l’application (https)')}</div>
      {area('vpnFeatures', 'Fonctionnalités réellement incluses (une par ligne)')}{area('vpnGuide', 'Instructions d’installation')}
    </section>
    <section className="card cb-form"><h2>IPRoyal (IP fixes ISP)</h2>
      {box('ipOn', 'Activer')}
      {txt('ipToken', 'Jeton API revendeur', 'password', d.data?.hasIpToken ? 'Enregistré (laisser vide)' : '')}
    </section>
    <section className="card cb-form"><h2>Marge</h2>
      <div className="cb-grid">{num('marginBps', 'Marge (%)', 100)}{num('minMarginUsd', 'Marge minimale par achat ($)')}</div>
      <button className="btn p" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </section>
    {d.data?.renewals.length > 0 && <section className="card cb-form"><h2>Renouvellements à vérifier</h2>
      {d.data.renewals.map((r: any) => <div key={r.id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><small style={{ overflowWrap: 'anywhere' }}>{r.subId} · {money(r.priceUnits)}</small><button className="btn sm" onClick={() => act(r.id, 'confirm')}>Confirmer</button><button className="btn sm d" onClick={() => act(r.id, 'refund')}>Rembourser</button></div>)}
    </section>}
    <section className="card cb-form"><h2>Abonnements</h2>
      {d.data?.items.map((o: any) => <div key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{o.title}</b><SubState s={o.status} /></div>
        <small className="mut" style={{ overflowWrap: 'anywhere' }}>{o.user} · {money(o.priceUnits)} · {new Date(o.createdAtMs).toLocaleString('fr-FR')}{o.expiresAt ? ` · expire le ${new Date(o.expiresAt).toLocaleDateString('fr-FR')}` : ''} · {o.id}{Object.values(o.answers).length ? ` · usage : ${Object.values(o.answers).join(' / ')}` : ''}</small>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {o.status === 'processing' && <button className="btn sm" onClick={() => act(o.id, 'check')}>Relire</button>}
          {o.status === 'pending' && o.kind === 'vpn' && <button className="btn sm" onClick={() => act(o.id, 'confirm')}>Confirmer</button>}
          {o.status === 'active' && <button className="btn sm" onClick={() => act(o.id, 'revoke')}>Révoquer</button>}
          {!['failed', 'refunded'].includes(o.status) && <button className="btn sm d" onClick={() => act(o.id, 'refund')}>Rembourser</button>}
        </div></div>)}
      {!d.data?.items.length && <p className="mut">Aucun.</p>}
    </section>
  </div>;
}
