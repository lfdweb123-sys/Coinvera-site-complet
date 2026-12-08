'use client';
import { useData } from '@/lib/client';
import { day } from '@/components/Bits';
// Suivi du compte SMSPVA : un solde SMSPVA insuffisant empêche d'obtenir ou de recevoir les codes (les utilisateurs sont alors remboursés) ; un karma bas limite l'accès à l'API (erreur 411).
const ST: Record<string, string> = { reserved: 'Achat en cours', review: 'Vérification', preparing: 'Préparation', waiting: 'En attente du code', received: 'Code reçu', failed: 'Remboursé' };
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export default function AdminSmspva() {
  const { data, error, loading } = useData('/api/admin/smspva'); const a = data?.account, counts = data?.counts ?? {};
  return <div className="stack"><h1 style={{ margin: 0 }}>Numéros SMSPVA</h1>
    {error && <p className="err" role="alert">{error}</p>}
    {data && !data.configured && <div className="card err" role="alert"><b>SMSPVA n’est pas configuré</b> : renseignez la variable SMSPVA_API_KEY (le module reste inactif sans clé).</div>}
    <div className="card"><h3 style={{ marginTop: 0 }}>Compte SMSPVA</h3>
      {loading ? <p className="mut">Chargement…</p> : a ? <div className="kv"><div>Compte <b>{a.name}</b></div><div>Solde <b>{a.balance}</b> <span className="mut">(USD)</span></div><div>Karma <b>{a.karma}</b></div><div className="mut">Marge appliquée : +{(data.markupBps / 100).toLocaleString('fr-FR')} % (SMSPVA_MARKUP_BPS)</div></div>
        : <p className="err" role="alert">Impossible de lire le compte SMSPVA : vérifiez la variable SMSPVA_API_KEY et la connexion au service.</p>}</div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Commandes chez nous</h3><div className="kv">{Object.keys(ST).map(k => <div key={k}>{ST[k]} <b>{counts[k] ?? 0}</b></div>)}</div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Dernières commandes</h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Date</th><th>Utilisateur</th><th>Type</th><th>Service</th><th>Pays</th><th>Statut</th><th>Prix</th><th>Coût SMSPVA</th><th>Détail</th></tr></thead><tbody>
      {(data?.recent ?? []).map((r: any) => <tr key={r.id}><td>{r.requestedAt ? day(new Date(r.requestedAt).toISOString()) : '—'}</td><td>{r.merchantId.slice(0, 8)}…</td><td>{r.kind === 'reuse' ? 'Rachat' : 'Achat'}</td><td>{r.service}</td><td>{r.country}</td><td>{ST[r.status] ?? r.status}</td><td>{usd(r.chargeUsd)}</td><td>{r.providerPrice ?? '—'}</td><td>{r.error ?? ''}</td></tr>)}
      {!data?.recent?.length && !loading && <tr><td colSpan={9} className="mut">Aucune commande pour le moment.</td></tr>}</tbody></table></div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Commandes d’activation en cours chez SMSPVA <span className="mut">· {data?.providerOrders?.length ?? 0}</span></h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>N°</th><th>Service</th><th>Pays</th><th>Numéro</th><th>Statut</th><th>Expire dans</th></tr></thead><tbody>
      {(data?.providerOrders ?? []).map((o: any) => <tr key={o.orderId}><td>{o.orderId}</td><td>{o.service ?? '—'}</td><td>{o.country ?? o.countryCode}</td><td>{o.countryCode}{o.phoneNumber}</td><td>{o.status ?? '—'}</td><td>{o.orderExpireIn != null ? `${Math.floor(o.orderExpireIn / 60)} min` : '—'}</td></tr>)}
      {!data?.providerOrders?.length && !loading && <tr><td colSpan={6} className="mut">Aucune commande en cours.</td></tr>}</tbody></table></div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Locations en cours chez SMSPVA <span className="mut">· {data?.rentals?.length ?? 0}</span></h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>N°</th><th>Service</th><th>Pays</th><th>Numéro</th><th>Opérateur</th><th>Fin</th></tr></thead><tbody>
      {(data?.rentals ?? []).map((o: any) => <tr key={o.id}><td>{o.id}</td><td>{o.sname}</td><td>{o.cname}</td><td>{o.ccode}{o.pnumber}</td><td>{o.provider ?? '—'}</td><td>{o.until ? day(new Date(o.until * 1000).toISOString()) : '—'}</td></tr>)}
      {!data?.rentals?.length && !loading && <tr><td colSpan={6} className="mut">Aucune location en cours.</td></tr>}</tbody></table></div></div></div>;
}
