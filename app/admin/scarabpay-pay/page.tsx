'use client';
import { useData } from '@/lib/client';
import { day } from '@/components/Bits';
// Encaissement ScarabPay : page à part (les cartes pro ont la leur : « Virtuals cards pro »). Tout est automatique ; cette page ne sert qu'à contrôler.
const ST: Record<string, string> = { confirmed: 'Payé', pending: 'En attente', expired: 'Expiré' };
const usd = (n: number | null | undefined) => n == null ? '—' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const Ok = ({ v, yes, no }: { v: boolean; yes: string; no: string }) => <span className={v ? '' : 'err'}>{v ? '✓ ' + yes : '✗ ' + no}</span>;
export default function AdminScarabPay() {
  const { data, error, loading } = useData('/api/admin/scarabpay-pay'); const c = data?.config, s = data?.stats;
  return <div className="stack"><h1 style={{ margin: 0 }}>Encaissement ScarabPay</h1>
    {error && <p className="err" role="alert">{error}</p>}
    <div className="card stack"><h3 style={{ margin: 0 }}>Configuration</h3>
      {loading ? <p className="mut">Chargement…</p> : c && <div className="kv">
        <div><Ok v={c.liveKey} yes="Clé de production renseignée" no="Clé de production absente (SCARABPAY_API_KEY)" /></div>
        <div><Ok v={c.webhookSecret} yes="Secret du webhook renseigné" no="Secret du webhook absent (SCARABPAY_PAY_WEBHOOK_SECRET)" /></div>
        <div>Moyens proposés au client : <b>{c.methods?.length ? c.methods.map((m: string) => m === 'card' ? 'Carte' : m === 'crypto2' ? 'Crypto (autre option)' : 'Crypto').join(' + ') : 'aucun'}</b> <span className="mut">(le client choisit)</span></div>
        {c.gatewayError && <div className="err">Crypto (autre option) indisponible : {c.gatewayError === 'no_key' ? 'aucune clé CryptoInfra configurée.' : c.gatewayError === 'cards_not_configured' ? 'la clé CryptoInfra est refusée.' : 'la clé CryptoInfra actuelle n’a pas accès à la passerelle de paiement.'} Il faut une clé créée sur merchant.cryptoinfra.net, dans la variable CRYPTOINFRA_GATEWAY_API_KEY.</div>}
        <div className="mut">Webhook à déclarer dans le projet de paiement : {c.webhookUrl}</div>
        <div>Dernier événement reçu : <b>{data.lastWebhook?.lastAt ? `${day(new Date(data.lastWebhook.lastAt).toISOString())} (${data.lastWebhook.lastEvent})` : 'aucun'}</b></div>
        <div>Dernière relecture planifiée : <b>{data.lastRead ? day(new Date(data.lastRead).toISOString()) : 'aucune'}</b></div></div>}
      {data && !c?.liveKey && <p className="err" role="alert">Sans clé de production, le paiement par crypto n’est pas proposé : seule la carte reste disponible.</p>}</div>
    <div className="card stack"><h3 style={{ margin: 0 }}>Projet ScarabPay</h3>
      {data?.project ? <div className="kv"><div>Projet <b>{data.project.name}</b> ({data.project.status})</div><div>Frais ScarabPay <b>{data.project.fee_percent} %</b></div><div>Solde disponible <b>{data.balance ? `${data.balance.available} ${data.balance.currency}` : '—'}</b></div></div>
        : <p className="mut">{c?.liveKey ? 'Projet injoignable pour le moment.' : 'Non configuré.'}</p>}</div>
    <div className="card stack"><h3 style={{ margin: 0 }}>Activité (500 dernières transactions)</h3>
      {s && <div className="kv"><div>Factures ScarabPay <b>{s.total}</b></div><div>Payées <b>{s.confirmed}</b></div><div>En attente <b>{s.pending}</b></div><div>Expirées <b>{s.expired}</b></div><div>Paiements incomplets crédités <b>{s.partial}</b></div><div>Encaissé (production) <b>{usd(s.receivedUsd)}</b></div><div>Frais totaux <b>{usd(s.feesUsd)}</b></div></div>}</div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Factures récentes</h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Date</th><th>Transaction</th><th>Facture</th><th>Mode</th><th>Statut</th><th>Montant</th><th>Frais</th><th>Détail</th></tr></thead><tbody>
      {(data?.items ?? []).map((r: any) => <tr key={r.id}><td>{r.at ? day(new Date(r.at).toISOString()) : '—'}</td><td>{r.id.slice(0, 10)}…</td><td>{r.invoice}</td><td>Production</td><td>{ST[r.status] ?? r.status}</td><td>{usd(r.amount)}</td><td>{usd(r.fees)}</td><td>{r.partial ? `Incomplet : ${usd(r.amount)} reçus sur ${usd(r.expected)}` : r.title}</td></tr>)}
      {!data?.items?.length && !loading && <tr><td colSpan={8} className="mut">Aucun paiement ScarabPay pour le moment.</td></tr>}</tbody></table></div></div></div>;
}
