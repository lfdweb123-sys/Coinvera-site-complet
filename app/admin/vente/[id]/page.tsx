'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { setActingFor, useData } from '@/lib/client';
import { PageHead, usd } from '@/components/Bits';
import BalanceAdjust from '@/components/BalanceAdjust';
import CardsPage from '@/app/dashboard/cards/page';
import ProPage from '@/app/dashboard/carte-pro/page';
import SmsPage from '@/app/dashboard/smspva/page';
import Numbers1Page from '@/app/dashboard/numeros/page';
import Numbers2Page from '@/app/dashboard/proxnum/page';
import EsimPage from '@/app/dashboard/esim/page';

const TABS: [string, string, React.ComponentType][] = [['cards', 'Carte standard', CardsPage], ['pro', 'Carte pro', ProPage], ['sms', 'WhatsApp et SMS', SmsPage], ['num1', 'WhatsApp et telegram 1', Numbers1Page], ['num2', 'WhatsApp et telegram 2', Numbers2Page], ['esim', 'eSIM Pro', EsimPage]];

/** La page d'achat du client, avec les appels faits à son nom (posé avant son affichage, retiré en la quittant). */
function AsClient({ id, Page }: { id: string; Page: React.ComponentType }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { setActingFor(id); setReady(true); return () => setActingFor(null); }, [id]);
  return ready ? <Page /> : null;
}
export default function Vente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const c = useData(`/api/admin/merchants/${id}`);
  const [tab, setTab] = useState('cards'), [adj, setAdj] = useState(false), [rev, setRev] = useState(0);
  const m = c.data, Page = TABS.find(t => t[0] === tab)![2];
  return <div className="stack"><PageHead title="Vente pour un client" sub={m ? `${m.fullName || m.email} · ${m.email}` : ''} />
    {c.error && <p className="err" role="alert">{c.error}</p>}
    {m && <><div className="card"><div className="kv"><div>Solde disponible <b>{usd(m.available)}</b></div><div>Crédit cartes <b>{usd(m.cardCredit)}</b></div><div>Crédit cartes pro <b>{usd(m.scarabCredit)}</b></div></div>
        <p className="mut" style={{ margin: '10px 0' }}>1. Créditez le montant que le client vous a payé. 2. Achetez ci-dessous : le montant est prélevé sur son solde au prix normal.</p>
        <div className="btns"><button className="btn p" onClick={() => setAdj(true)}>Créditer le paiement reçu</button><Link className="btn" href="/admin/merchants">Retour</Link></div></div>
      <div className="btns" role="tablist" aria-label="Service">{TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={'btn sm' + (tab === k ? ' p' : '')} onClick={() => setTab(k)}>{label}</button>)}</div>
      <AsClient key={tab + rev} id={id} Page={Page} /></>}
    {adj && m && <BalanceAdjust m={m} onClose={() => setAdj(false)} onDone={() => { c.reload(); setRev(r => r + 1); }} />}</div>;
}
