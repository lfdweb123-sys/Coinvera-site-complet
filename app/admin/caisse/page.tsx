'use client';
import { useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
const when = (t?: number | null) => t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const n = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--bd, #e5e7eb)' };
export default function AdminCaisse() {
  const { data, loading, error, reload } = useData('/api/admin/caisse'); const [err, setErr] = useState(''), [busy, setBusy] = useState(''), [bps, setBps] = useState(''), [wbps, setWbps] = useState('');
  const act = async (id: string, body: object, ask?: string) => { if (ask && !confirm(ask)) return; setBusy(id); setErr(''); try { await api('/api/admin/caisse', { method: 'POST', body: JSON.stringify(body) }); reload(); } catch (e) { setErr(msg(e)); } setBusy(''); };
  const w: any[] = data?.withdrawals ?? [], shops: any[] = data?.shops ?? [], pending = w.filter(x => ['pending', 'processing', 'review', 'sending'].includes(x.status)), SL: Record<string, string> = { pending: 'en attente d’envoi', sending: 'envoi en cours', processing: 'en cours chez l’opérateur', review: 'à vérifier' };
  const dest = (p: any) => !p ? '—' : p.type === 'momo' ? `${p.methodName} · ${p.phone}` : `${p.bankName} · ${p.accountNumber} · ${p.accountName}`;
  return <div className="stack"><PageHead title="Caisse" sub="Retraits des boutiques à verser, boutiques abonnées et commission payée par les clients." />
    {(error || err) && <div className="err">{error || err}</div>}{loading && <p className="mut">Chargement…</p>}
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Commission payée par les clients</h3>
      <p className="mut" style={{ marginTop: 0 }}>Actuellement {((data?.settings?.commissionBps ?? 0) / 100).toFixed(2)} % du montant de la commande, en plus des frais de l’opérateur. Le marchand reçoit toujours le montant exact.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="in" style={{ maxWidth: 160 }} inputMode="numeric" placeholder="En points de base (200 = 2 %)" value={bps} onChange={e => setBps(e.target.value.replace(/\D/g, ''))} /><button className="btn" disabled={!bps || busy === 'c'} onClick={() => act('c', { action: 'commission', bps: Number(bps) }, `Appliquer ${(Number(bps) / 100).toFixed(2)} % ?`)}>Appliquer</button></div></section>
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Frais de retrait payés par les marchands</h3>
      <p className="mut" style={{ marginTop: 0 }}>Actuellement {((data?.settings?.withdrawFeeBps ?? 0) / 100).toFixed(2)} % du montant retiré, déduits du portefeuille du marchand en plus du montant reçu. Les frais réels de FeexPay sont débités de votre solde FeexPay : réglez ce taux pour qu’il les couvre.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="in" style={{ maxWidth: 160 }} inputMode="numeric" placeholder="En points de base (200 = 2 %)" value={wbps} onChange={e => setWbps(e.target.value.replace(/\D/g, ''))} /><button className="btn" disabled={!wbps || busy === 'wf'} onClick={() => act('wf', { action: 'withdrawfee', bps: Number(wbps) }, `Appliquer ${(Number(wbps) / 100).toFixed(2)} % ?`)}>Appliquer</button></div></section>
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Retraits à suivre ({pending.length})</h3>
      {!pending.length && <p className="mut">Aucun retrait à suivre. Les retraits partent automatiquement vers FeexPay ; n’intervenez que sur ceux « à vérifier » ou bloqués.</p>}
      {pending.map(x => <div key={x.id} style={row}><div style={{ minWidth: 0 }}><b>{n(x.amount)} {x.cur === 'XOF' ? 'FCFA' : 'NGN'}</b> · {x.shopName} <span className="cx-badge" style={{ background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: 99, fontSize: 12 }}>{SL[x.status]}</span> <span className="mut">({x.cc})</span><div className="mut" style={{ fontSize: 13, wordBreak: 'break-all' }}>{dest(x.payout)} · {when(x.createdAt)}</div></div>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn" disabled={busy === x.id} onClick={() => act(x.id, { action: 'withdrawal', id: x.id, decision: 'paid' }, 'Confirmer que le montant a été versé ?')}>Marquer payé</button><button className="btn ghost" disabled={busy === x.id} onClick={() => act(x.id, { action: 'withdrawal', id: x.id, decision: 'reject' }, 'Refuser et rembourser le portefeuille ?')}>Refuser</button></div></div>)}</section>
    <section className="card" style={{ padding: 18 }}><h3 style={{ marginTop: 0 }}>Boutiques ({shops.length})</h3>
      {!shops.length && <p className="mut">Aucune boutique.</p>}
      {shops.map(s => <div key={s.uid} style={row}><div style={{ minWidth: 0 }}><b>{s.name}</b> <span className="mut">{s.cc} · {s.email}</span><div className="mut" style={{ fontSize: 13 }}>{s.plan ? `Formule ${s.plan} jusqu’au ${when(s.subUntil)}` : 'Aucun abonnement'} · Portefeuille {n(s.balance ?? 0)} · {s.status === 'suspended' ? 'suspendue' : 'active'}</div></div>
        <button className="btn ghost" disabled={busy === s.uid} onClick={() => act(s.uid, { action: 'suspend', uid: s.uid, suspended: s.status !== 'suspended' }, s.status === 'suspended' ? 'Réactiver cette boutique ?' : 'Suspendre cette boutique ?')}>{s.status === 'suspended' ? 'Réactiver' : 'Suspendre'}</button></div>)}</section>
  </div>;
}
