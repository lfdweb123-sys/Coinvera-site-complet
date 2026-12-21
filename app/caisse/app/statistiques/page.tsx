'use client';
import { useCaisse } from '@/lib/caisse/app';
import { useApi } from '@/lib/caisse/data';
import { CLink, fmt } from '@/lib/caisse/ui';
import { Head, Locked, Skeleton } from '@/lib/caisse/bits';
function Inner() {
  const { me } = useCaisse(), L = me.shop.label, { data, loading, error } = useApi<any>('/api/caisse/stats');
  if (loading) return <Skeleton />; if (error || !data) return <div className="cx-err">{error || 'Statistiques indisponibles.'}</div>;
  const max = Math.max(1, ...data.series.map((x: any) => x.v));
  return <>
    <div className="cx-stats"><div className="cx-card cx-stat"><span>Chiffre d’affaires (30 jours)</span><b>{fmt(data.revenue)} {L}</b></div><div className="cx-card cx-stat"><span>Commandes payées</span><b>{data.orders}</b></div><div className="cx-card cx-stat"><span>Panier moyen</span><b>{fmt(data.avg)} {L}</b></div><div className="cx-card cx-stat"><span>Taux de paiement</span><b>{data.conversion} %</b></div></div>
    <section className="cx-card" style={{ marginBottom: 18 }}><div className="cx-row" style={{ justifyContent: 'space-between', marginBottom: 14 }}><h3>Encaissements des 30 derniers jours</h3><span className="cx-mut cx-sm">Reste à encaisser : <b style={{ color: 'var(--ink)' }}>{fmt(data.unpaid)} {L}</b></span></div>
      <div className="cx-bars" role="img" aria-label="Encaissements par jour">{data.series.map((x: any) => <i key={x.d} title={`${x.d} : ${fmt(x.v)} ${L}`} style={{ height: `${Math.max(2, (x.v / max) * 100)}%` }} />)}</div>
      <div className="cx-row" style={{ justifyContent: 'space-between', marginTop: 8 }}><span className="cx-mut cx-xs">{data.series[0]?.d}</span><span className="cx-mut cx-xs">{data.series[data.series.length - 1]?.d}</span></div></section>
    <div className="cx-grid2" style={{ alignItems: 'start' }}>
      <section className="cx-card"><h3 style={{ marginBottom: 6 }}>Meilleurs produits</h3>{!data.top.length ? <p className="cx-mut" style={{ padding: '14px 0' }}>Pas encore de ventes sur la période.</p> : <div className="cx-list">{data.top.map((p: any) => <div className="cx-item" key={p.name}><div className="cx-t"><b>{p.name}</b><span className="cx-mut cx-sm">{p.qty} vendu{p.qty > 1 ? 's' : ''}</span></div><b>{fmt(p.total)} {L}</b></div>)}</div>}</section>
      <section className="cx-card"><h3 style={{ marginBottom: 6 }}>Meilleurs clients</h3>{!data.customers.length ? <p className="cx-mut" style={{ padding: '14px 0' }}>Pas encore de clients sur la période.</p> : <div className="cx-list">{data.customers.map((c: any) => <div className="cx-item" key={c.name}><div className="cx-t"><b>{c.name}</b><span className="cx-mut cx-sm">{c.orders} commande{c.orders > 1 ? 's' : ''}</span></div><b>{fmt(c.total)} {L}</b></div>)}</div>}</section></div></>;
}
export default function Statistiques() {
  const { me } = useCaisse();
  return <><Head title="Statistiques" sub="Comprenez ce qui se vend et qui paie." />
    {me.shop.features.includes('stats') ? <Inner /> : <Locked title="Statistiques de ventes" text="Chiffre d’affaires, panier moyen, taux de paiement, meilleurs produits et meilleurs clients, calculés automatiquement sur vos commandes." to={<CLink to="/app/abonnement" className="cx-btn p">Voir les formules</CLink>} />}</>;
}
