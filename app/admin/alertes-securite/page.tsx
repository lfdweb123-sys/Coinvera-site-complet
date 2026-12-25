'use client';
import { useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { useConfirm } from '@/components/Confirm';
const when = (t?: number | null) => t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export default function Alertes() {
  const confirm = useConfirm();
  const { data, loading, error, reload } = useData('/api/admin/security-alerts'); const [err, setErr] = useState(''), [busy, setBusy] = useState('');
  const act = async (id: string, body: object, ask: { title: string; message?: string }) => { if (!(await confirm({ ...ask, confirmLabel: 'Débloquer' }))) return; setBusy(id); setErr(''); try { await api('/api/admin/security-alerts', { method: 'POST', body: JSON.stringify(body) }); reload(); } catch (e) { setErr(msg(e)); } setBusy(''); };
  const locked: any[] = data?.locked ?? [], ips: any[] = data?.ips ?? [], alerts: any[] = data?.alerts ?? [];
  return <div className="stack"><PageHead title="Alertes de sécurité" sub="Comptes verrouillés et adresses bloquées automatiquement. Examinez, puis débloquez si la personne a expliqué ce qu’elle faisait (appel au support)." />
    {(error || err) && <div className="err">{error || err}</div>}{loading && <p className="mut">Chargement…</p>}
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Comptes verrouillés ({locked.length})</h3>
      {!locked.length && <p className="mut">Aucun compte verrouillé.</p>}
      {locked.map(l => <div key={l.uid} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--bd, #e5e7eb)' }}>
        <div style={{ minWidth: 0 }}><b style={{ wordBreak: 'break-all' }}>{l.email}</b> <span className="mut">{l.name}</span><div className="mut" style={{ fontSize: 13 }}>{when(l.at)} · {l.detail}</div></div>
        <button className="btn" disabled={busy === l.uid} onClick={() => act(l.uid, { action: 'unlock', uid: l.uid }, { title: 'Débloquer ce compte ?', message: 'À faire seulement après l’appel de l’utilisateur.' })}>Débloquer</button></div>)}</section>
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Adresses IP bloquées ({ips.length})</h3>
      {!ips.length && <p className="mut">Aucune adresse bloquée.</p>}
      {ips.map(i => <div key={i.ip} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--bd, #e5e7eb)' }}>
        <div style={{ minWidth: 0 }}><code>{i.ip}</code><div className="mut" style={{ fontSize: 13 }}>{when(i.at)} → jusqu’au {when(i.until)} · {i.detail}</div></div>
        <button className="btn" disabled={busy === i.ip} onClick={() => act(i.ip, { action: 'unblock', ip: i.ip }, { title: 'Débloquer cette adresse IP ?' })}>Débloquer</button></div>)}</section>
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Historique des alertes</h3>
      {!alerts.length && <p className="mut">Aucune alerte.</p>}
      {alerts.map(a => <div key={a.id} style={{ padding: '8px 0', borderTop: '1px solid var(--bd, #e5e7eb)' }}><b>{a.kindLabel}</b> · {a.type === 'account' ? 'Compte' : 'IP'} <span style={{ wordBreak: 'break-all' }}>{a.email ?? a.target}</span> · <span className="mut">{when(a.at)} · {a.status === 'open' ? 'ouverte' : 'traitée'}</span><div className="mut" style={{ fontSize: 13 }}>{a.detail}</div></div>)}</section></div>;
}
