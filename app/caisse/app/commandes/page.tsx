'use client';
import { useState } from 'react';
import { Download, Link2, Lock, Mail, MessageCircle, Search, X, XCircle } from 'lucide-react';
import { api, auth, msg } from '@/lib/client';
import { useCaisse } from '@/lib/caisse/app';
import { useAsk } from '@/lib/caisse/confirm';
import { useApi } from '@/lib/caisse/data';
import { CLink, copy, fmt, initial, timeFr, waLink } from '@/lib/caisse/ui';
import { Empty, Head, OrderBadge, Sheet, Skeleton, waWhy } from '@/lib/caisse/bits';
const TABS = [['all', 'Toutes'], ['unpaid', 'À payer'], ['paid', 'Payées'], ['cancelled', 'Annulées']] as const;
export default function Commandes() {
  const { me, toast } = useCaisse(), { node: askNode, ask } = useAsk(), s = me.shop, { data, loading, error, reload } = useApi<{ items: any[]; base: string }>('/api/caisse/orders'); const [tab, setTab] = useState<string>('all'), [q, setQ] = useState(''), [sel, setSel] = useState<any>(null), [busy, setBusy] = useState(false), [waErr, setWaErr] = useState('');
  const list = (data?.items ?? []).filter(o => (tab === 'all' || o.status === tab) && (!q || `${o.customer?.name} ${o.no}`.toLowerCase().includes(q.toLowerCase())));
  const url = (o: any) => `${data?.base}/p/${o.id}`;
  const act = async (o: any, action: 'cancel' | 'remind') => { if (action === 'cancel' && !(await ask({ title: 'Annuler cette commande ?', message: `Commande n° ${o.no} de ${o.customer?.name} : son lien de paiement ne fonctionnera plus.`, ok: 'Oui, annuler' }))) return; setBusy(true); setWaErr(''); try { const r = await api(`/api/caisse/orders/${o.id}`, { method: 'POST', body: JSON.stringify({ action }) }); toast(action === 'cancel' ? 'Commande annulée' : r.ok ? `Relance envoyée par ${[r.wa?.sent && 'WhatsApp', r.email && 'e-mail'].filter(Boolean).join(' et ')}` : 'Relance non envoyée'); const why = action === 'remind' && r.wa && !r.wa.sent && r.wa.reason !== 'off' ? waWhy(r.wa) : ''; setWaErr(why); if (!why) setSel(null); reload(); } catch (e) { toast(msg(e)); } setBusy(false); };
  const all = data?.items ?? [], count = (k: string) => k === 'all' ? all.length : all.filter(o => o.status === k).length, canExport = s.features.includes('export');
  const exportCsv = async () => { if (!canExport) return toast('L’export est disponible avec la formule Pro.'); try { const t = await auth.currentUser?.getIdToken(); const r = await fetch('/api/caisse/orders/export', { headers: { Authorization: `Bearer ${t}` } }); if (!r.ok) throw new Error(); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `commandes-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href); } catch { toast('Export impossible pour le moment'); } };
  return <>{askNode}<Head title="Commandes" sub={`${all.length} commande${all.length > 1 ? 's' : ''} au total.`}><button className="cx-btn" onClick={exportCsv}>{canExport ? <Download size={18} /> : <Lock size={16} />}Exporter</button></Head>
    <div className="cx-tools"><div className="cx-seg" role="tablist" aria-label="Filtrer les commandes">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span>{l}</span><i>{count(k)}</i></button>)}</div>
      <div className="cx-search"><Search size={18} aria-hidden="true" /><input className="cx-in" placeholder="Rechercher un client ou un numéro de commande" value={q} onChange={e => setQ(e.target.value)} aria-label="Rechercher" />{q && <button onClick={() => setQ('')} aria-label="Effacer la recherche"><X size={18} /></button>}</div></div>
    {error && <div className="cx-err">{error}</div>}
    <section className="cx-card" style={{ padding: '6px 20px' }}>{loading ? <Skeleton /> : !list.length ? <Empty text={q ? 'Aucune commande ne correspond à votre recherche.' : 'Aucune commande ici.'} /> : <div className="cx-list">{list.map(o => <button key={o.id} className="cx-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', width: '100%', cursor: 'pointer', textAlign: 'left' }} onClick={() => { setWaErr(''); setSel(o); }}><span className="cx-av">{initial(o.customer?.name)}</span><div className="cx-t"><b>{o.customer?.name}</b><span className="cx-mut cx-sm">N° {o.no} · {timeFr(o.createdAt)}{o.source === 'catalogue' ? ' · catalogue' : ''}</span></div><div className="cx-r"><b>{fmt(o.total)} {s.label}</b><OrderBadge s={o.status} /></div></button>)}</div>}</section>
    {sel && <Sheet title={`Commande n° ${sel.no}`} onClose={() => setSel(null)}>
      <div className="cx-row" style={{ justifyContent: 'space-between' }}><b>{sel.customer?.name}</b><OrderBadge s={sel.status} /></div>
      <div className="cx-list">{sel.items.map((i: any, k: number) => <div className="cx-item" key={k}><span>{i.qty} × {i.name}</span><b>{fmt(i.price * i.qty)} {s.label}</b></div>)}</div>
      <div className="cx-total"><span>Total</span><span>{fmt(sel.total)} {s.label}</span></div>
      {sel.status === 'paid' && <p className="cx-mut cx-sm">Payée le {timeFr(sel.paidAt)}.</p>}
      {waErr && <div className="cx-warnb" style={{ overflowWrap: 'anywhere' }} role="alert">WhatsApp non envoyé. {waErr}</div>}
      {sel.status === 'unpaid' && <>
        <a className="cx-btn p w" href={waLink(sel.customer?.phone, `Bonjour ${sel.customer?.name}, petit rappel pour votre commande n° ${sel.no} chez ${s.name} (${fmt(sel.total)} ${s.label}). Vous pouvez régler ici : ${url(sel)}`)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />Relancer sur WhatsApp</a>
        {(sel.customer?.email || sel.customer?.phone) && <button className="cx-btn w" disabled={busy} onClick={() => act(sel, 'remind')}><Mail size={18} />Relancer automatiquement</button>}
        <button className="cx-btn w" onClick={async () => toast((await copy(url(sel))) ? 'Lien copié' : 'Copie impossible')}><Link2 size={18} />Copier le lien de paiement</button>
        <button className="cx-btn bad w" disabled={busy} onClick={() => act(sel, 'cancel')}><XCircle size={18} />Annuler la commande</button></>}</Sheet>}</>;
}
