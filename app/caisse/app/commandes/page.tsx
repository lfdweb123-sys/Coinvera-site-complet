'use client';
import { useState } from 'react';
import { Link2, Mail, MessageCircle, Search, XCircle } from 'lucide-react';
import { api, msg } from '@/lib/client';
import { useCaisse } from '@/lib/caisse/app';
import { useApi } from '@/lib/caisse/data';
import { CLink, copy, fmt, timeFr, waLink } from '@/lib/caisse/ui';
import { Empty, Head, OrderBadge, Sheet, Skeleton } from '@/lib/caisse/bits';
const TABS = [['all', 'Toutes'], ['unpaid', 'À payer'], ['paid', 'Payées'], ['cancelled', 'Annulées']] as const;
export default function Commandes() {
  const { me, toast } = useCaisse(), s = me.shop, { data, loading, error, reload } = useApi<{ items: any[]; base: string }>('/api/caisse/orders'); const [tab, setTab] = useState<string>('all'), [q, setQ] = useState(''), [sel, setSel] = useState<any>(null), [busy, setBusy] = useState(false);
  const list = (data?.items ?? []).filter(o => (tab === 'all' || o.status === tab) && (!q || `${o.customer?.name} ${o.no}`.toLowerCase().includes(q.toLowerCase())));
  const url = (o: any) => `${data?.base}/p/${o.id}`;
  const act = async (o: any, action: 'cancel' | 'remind') => { if (action === 'cancel' && !confirm('Annuler cette commande ?')) return; setBusy(true); try { await api(`/api/caisse/orders/${o.id}`, { method: 'POST', body: JSON.stringify({ action }) }); toast(action === 'cancel' ? 'Commande annulée' : 'Relance envoyée par e-mail'); setSel(null); reload(); } catch (e) { toast(msg(e)); } setBusy(false); };
  return <><Head title="Commandes" sub={`${data?.items.length ?? 0} commande(s) au total.`}><CLink to="/app/vendre" className="cx-btn p">Nouvelle vente</CLink></Head>
    <div className="cx-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={'cx-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
    <div style={{ position: 'relative', marginBottom: 14 }}><Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--mut)' }} aria-hidden="true" /><input className="cx-in" style={{ paddingLeft: 42 }} placeholder="Rechercher un client ou un numéro" value={q} onChange={e => setQ(e.target.value)} aria-label="Rechercher" /></div>
    {error && <div className="cx-err">{error}</div>}
    <section className="cx-card">{loading ? <Skeleton /> : !list.length ? <Empty text="Aucune commande ici." /> : <div className="cx-list">{list.map(o => <button key={o.id} className="cx-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', width: '100%', cursor: 'pointer', textAlign: 'left' }} onClick={() => setSel(o)}><div className="t"><b>{o.customer?.name}</b><span className="cx-mut cx-sm">N° {o.no} · {timeFr(o.createdAt)}{o.source === 'catalogue' ? ' · catalogue' : ''}</span></div><div className="r"><b>{fmt(o.total)} {s.label}</b><OrderBadge s={o.status} /></div></button>)}</div>}</section>
    {sel && <Sheet title={`Commande n° ${sel.no}`} onClose={() => setSel(null)}>
      <div className="cx-row" style={{ justifyContent: 'space-between' }}><b>{sel.customer?.name}</b><OrderBadge s={sel.status} /></div>
      <div className="cx-list">{sel.items.map((i: any, k: number) => <div className="cx-item" key={k}><span>{i.qty} × {i.name}</span><b>{fmt(i.price * i.qty)} {s.label}</b></div>)}</div>
      <div className="cx-total"><span>Total</span><span>{fmt(sel.total)} {s.label}</span></div>
      {sel.status === 'paid' && <p className="cx-mut cx-sm">Payée le {timeFr(sel.paidAt)}.</p>}
      {sel.status === 'unpaid' && <>
        <a className="cx-btn p w" href={waLink(sel.customer?.phone, `Bonjour ${sel.customer?.name}, petit rappel pour votre commande n° ${sel.no} chez ${s.name} (${fmt(sel.total)} ${s.label}). Vous pouvez régler ici : ${url(sel)}`)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />Relancer sur WhatsApp</a>
        {sel.customer?.email && <button className="cx-btn w" disabled={busy} onClick={() => act(sel, 'remind')}><Mail size={18} />Relancer par e-mail</button>}
        <button className="cx-btn w" onClick={async () => toast((await copy(url(sel))) ? 'Lien copié' : 'Copie impossible')}><Link2 size={18} />Copier le lien de paiement</button>
        <button className="cx-btn bad w" disabled={busy} onClick={() => act(sel, 'cancel')}><XCircle size={18} />Annuler la commande</button></>}</Sheet>}</>;
}
