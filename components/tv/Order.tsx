'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api, msg } from '@/lib/client';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';

export type Selection = { source: 'g' | 'r' | 'b'; id: string; country: string; amount?: number; code?: string };
const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderTop: '1px solid var(--line)', fontWeight: strong ? 700 : 400 }}><span>{k}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span></div>;

/** Récapitulatif puis paiement : le prix est calculé par le serveur, et le même identifiant de demande ne débite qu'une fois. */
export function Checkout({ selection, subscriber, customerName, netflix, countryLabel, ready }: { selection: Selection; subscriber?: string; customerName?: string; netflix?: boolean; countryLabel: string; ready: boolean }) {
  const [q, setQ] = useState<any>(null), [req, setReq] = useState(newId), [ok, setOk] = useState<any>(null), [e, setE] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [key, setKey] = useState('');
  const current = JSON.stringify([selection, subscriber]); const fresh = key === current;
  const recap = async () => {
    setE(''); setOk(null); setBusy(true);
    try { setQ(await api('/api/tv/orders', { method: 'POST', body: JSON.stringify({ action: 'quote', ...selection }) })); setKey(current); setReq(newId()); }
    catch (x) { setQ(null); setE(msg(x)); }
    setBusy(false);
  };
  const pay = async () => {
    setE(''); setBusy(true);
    try { setOk(await api('/api/tv/orders', { method: 'POST', body: JSON.stringify({ action: 'buy', ...selection, subscriber, countryConfirmed: sure, requestId: req, maxUnits: q.priceUnits }) })); setQ(null); }
    catch (x: any) { setE(msg(x)); if (x?.message === 'price_changed') { setQ(null); setReq(newId()); } }
    setBusy(false);
  };
  if (ok) {
    const good = ok.status === 'successful', bad = ok.status === 'failed';
    return <div className={bad ? 'err' : 'okm'} role="status"><b>{good ? 'Commande réussie.' : bad ? 'Commande échouée : vous n’avez pas été débité.' : 'Commande en cours de traitement.'}</b><br />{bad ? '' : <Link href="/dashboard/services/orders">{ok.kind === 'gift' ? 'Voir le code et le reçu dans mes commandes' : 'Suivre dans mes commandes'}</Link>}</div>;
  }
  return <div style={{ display: 'grid', gap: 10 }}>
    <Err m={e} />
    {(!q || !fresh) && <button className="btn p" disabled={busy || !ready} onClick={recap}>{busy ? 'Patientez…' : 'Voir le récapitulatif'}</button>}
    {q && fresh && <div>
      <h3 style={{ fontSize: 18, margin: '4px 0 8px' }}>Récapitulatif</h3>
      <Row k="Produit" v={q.title + (q.bouquet ? ' · ' + q.bouquet : '')} />
      <Row k="Pays" v={countryLabel} />
      {subscriber && <Row k="Numéro d’abonné" v={subscriber} />}
      {customerName && <Row k="Nom de l’abonné" v={customerName} />}
      <Row k="Montant" v={`${q.localAmount} ${q.localCurrency}`} />
      {q.localCurrency !== 'USD' && <Row k="Taux de change" v={`1 $ = ${q.fxRate} ${q.localCurrency}`} />}
      <Row k="Prix du service" v={money(q.serviceUnits)} />
      <Row k="Frais de l’opérateur" v={money(q.providerFeeUnits)} />
      <Row k="Frais Coinvera" v={money(q.feeUnits)} />
      <Row k="Total à payer" v={money(q.priceUnits)} strong />
      <Row k="Solde après paiement" v={q.remainingUnits < 0 ? 'Solde insuffisant' : money(q.remainingUnits)} />
      {(netflix || q.netflix) && <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '10px 0' }}><input type="checkbox" checked={sure} onChange={x => setSure(x.target.checked)} /> <span>Le compte à créditer est du pays de la carte ({countryLabel}). Une carte cadeau crédite un compte : elle ne renouvelle pas un abonnement à elle seule.</span></label>}
      <button className="btn p" style={{ marginTop: 10, width: '100%' }} disabled={busy || q.remainingUnits < 0 || ((netflix || q.netflix) && !sure)} onClick={pay}>{busy ? 'Paiement…' : 'Payer'}</button>
    </div>}
  </div>;
}
