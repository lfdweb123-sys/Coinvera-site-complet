'use client';
import { useData } from '@/lib/client';
import { day } from '@/components/Bits';
// Suivi des soldes négatifs : frais de refus de paiement avancés par Coinvera et pas encore remboursés par l'utilisateur. Les cartes restent gelées (jamais fermées) jusqu'à la régularisation.
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export default function AdminNegative() {
  const { data, error, loading } = useData('/api/admin/negative-balances'), rows: any[] = data?.rows ?? [];
  return <div className="stack"><h1 style={{ margin: 0 }}>Soldes négatifs</h1>{error && <p className="err" role="alert">{error}</p>}
    <div className="card"><div className="kv"><div>Utilisateurs concernés <b>{data?.count ?? 0}</b></div><div>Total dû à Coinvera <b>{usd(data?.total ?? 0)}</b></div></div>
      <p className="mut" style={{ marginBottom: 0 }}>Un solde devient négatif quand les frais d’un paiement refusé dépassent le solde de l’utilisateur. Ses cartes pro sont gelées automatiquement, relancées à J+1, J+3 et J+7, et jamais fermées pour ce motif. Le solde est régularisé par son prochain dépôt.</p></div>
    <div className="card"><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Utilisateur</th><th>Dû</th><th>Depuis</th><th>Jours</th><th>Relances</th><th>Cartes pro</th><th>Crédit cartes</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.uid}><td>{r.name ?? '—'}<div className="mut">{r.email ?? r.uid.slice(0, 8) + '…'}</div></td><td><b>{usd(r.owed)}</b></td><td>{r.since ? day(new Date(r.since).toISOString()) : '—'}</td><td>{r.days ?? '—'}</td><td>{r.reminders.length ? r.reminders.map((d: number) => 'J+' + d).join(', ') : 'Aucune'}</td><td>{r.frozen}/{r.cards} gelée(s)</td><td>{usd(r.credit)}</td></tr>)}
      {!rows.length && !loading && <tr><td colSpan={7} className="mut">Aucun solde négatif pour le moment.</td></tr>}</tbody></table></div></div></div>;
}
