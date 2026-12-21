'use client';
import { Plus, Link2, Share2, AlertTriangle } from 'lucide-react';
import { useCaisse } from '@/lib/caisse/app';
import { useApi } from '@/lib/caisse/data';
import { CLink, copy, fmt, timeFr, useBase } from '@/lib/caisse/ui';
import { Head, OrderBadge, Skeleton, Empty } from '@/lib/caisse/bits';
export default function Home() {
  const { me, toast } = useCaisse(), base = useBase(), { data, loading } = useApi<{ items: any[]; base: string }>('/api/caisse/orders'); const s = me.shop, L = s.label;
  const items = data?.items ?? [], month = new Date().toISOString().slice(0, 7);
  const paid = items.filter(o => o.status === 'paid'), unpaid = items.filter(o => o.status === 'unpaid');
  const monthPaid = paid.filter(o => o.paidAt && new Date(o.paidAt).toISOString().slice(0, 7) === month).reduce((a, o) => a + o.total, 0);
  const shopUrl = `${data?.base ?? ''}/s/${s.slug}`;
  return <><Head title={`Bonjour, ${s.name}`} sub="Voici où en sont vos ventes."><CLink to="/app/vendre" className="cx-btn p"><Plus size={18} />Nouvelle vente</CLink></Head>
    {!s.subActive && <div className="cx-card" style={{ marginBottom: 18, borderColor: 'var(--brand)', display: 'grid', gap: 10 }}><div className="cx-row"><AlertTriangle size={20} color="var(--warn)" /><b>{s.plan ? 'Votre abonnement a expiré' : 'Activez votre abonnement pour commencer'}</b></div><p className="cx-mut">Un abonnement actif est nécessaire pour créer des commandes et recevoir les paiements de vos clients. Votre portefeuille reste accessible.</p><div><CLink to="/app/abonnement" className="cx-btn p">Choisir une formule</CLink></div></div>}
    <div className="cx-stats"><div className="cx-card cx-stat"><span>Portefeuille</span><b>{fmt(s.balance)} {L}</b></div><div className="cx-card cx-stat"><span>Encaissé ce mois</span><b>{fmt(monthPaid)} {L}</b></div><div className="cx-card cx-stat"><span>À encaisser</span><b>{fmt(unpaid.reduce((a, o) => a + o.total, 0))} {L}</b></div><div className="cx-card cx-stat"><span>Commandes à payer</span><b>{unpaid.length}</b></div></div>
    <div className="cx-grid2" style={{ alignItems: 'start' }}>
      <section className="cx-card"><div className="cx-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><h3>Dernières commandes</h3><CLink to="/app/commandes" className="cx-btn sm g">Tout voir</CLink></div>
        {loading ? <Skeleton /> : !items.length ? <Empty text="Aucune commande pour le moment. Créez votre première vente !" /> : <div className="cx-list">{items.slice(0, 6).map(o => <div className="cx-item" key={o.id}><div className="cx-t"><b>{o.customer?.name}</b><span className="cx-mut cx-sm">N° {o.no} · {timeFr(o.createdAt)}</span></div><div className="cx-r"><b>{fmt(o.total)} {L}</b><OrderBadge s={o.status} /></div></div>)}</div>}</section>
      <section className="cx-card" style={{ display: 'grid', gap: 12 }}><h3>Votre catalogue en ligne</h3><p className="cx-mut cx-sm">Partagez ce lien : vos clients choisissent leurs produits, commandent et paient seuls.</p><div className="cx-in" style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{shopUrl}</span></div>
        <div className="cx-row"><button className="cx-btn" onClick={async () => toast((await copy(shopUrl)) ? 'Lien copié' : 'Copie impossible')}><Link2 size={16} />Copier</button><a className="cx-btn" href={`https://wa.me/?text=${encodeURIComponent(`Découvrez ma boutique ${s.name} : ${shopUrl}`)}`} target="_blank" rel="noopener noreferrer"><Share2 size={16} />WhatsApp</a><CLink to="/app/produits" className="cx-btn g">Gérer les produits</CLink></div></section></div></>;
}
