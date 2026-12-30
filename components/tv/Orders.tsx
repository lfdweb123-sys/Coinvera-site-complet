'use client';
import { useState } from 'react';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money } from '@/components/comms/Messaging';
import { countryName } from '@/lib/tv/countries';

export const TV_STATUS: Record<string, [string, string]> = { pending: ['warn', 'En attente'], processing: ['info', 'En cours'], awaiting_delivery: ['info', 'Livraison en attente'], successful: ['ok', 'Réussie'], failed: ['bad', 'Échouée'], refunded: ['info', 'Remboursée'] };
export const TvState = ({ s }: { s: string }) => { const [c, t] = TV_STATUS[s] ?? ['info', s]; return <span className={'badge ' + c}>{t}</span>; };

function Code({ id }: { id: string }) {
  const [codes, setCodes] = useState<{ number: string; pin: string }[] | null>(null), [e, setE] = useState(''), [copied, setCopied] = useState('');
  const show = async () => { setE(''); try { setCodes((await api(`/api/tv/orders/${encodeURIComponent(id)}/code`, { method: 'POST' })).codes); } catch (x) { setE(msg(x)); } };
  const copy = (v: string) => { navigator.clipboard.writeText(v); setCopied(v); setTimeout(() => setCopied(''), 1500); };
  if (!codes) return <><button className="btn sm p" onClick={show}>Voir le code</button><Err m={e} /></>;
  return <div style={{ display: 'grid', gap: 6 }}>{codes.map((c, i) => <div key={i} style={{ display: 'grid', gap: 4 }}>
    {[['Code', c.pin], ['Numéro', c.number]].filter(x => x[1]).map(([k, v]) => <div key={k} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><span>{k} : <b style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{v}</b></span><button className="btn sm" onClick={() => copy(v)}>{copied === v ? 'Copié' : k === 'Code' ? 'Copier le code' : 'Copier le numéro'}</button></div>)}
  </div>)}</div>;
}

export default function TvOrders() {
  const [page, setPage] = useState(1), [e, setE] = useState('');
  const d = useData(`/api/tv/orders?page=${page}`);
  const items: any[] = d.data?.items ?? [], pages = Math.max(1, Math.ceil((d.data?.total ?? 0) / 20));
  return <div className="stack"><PageHead title="Mes commandes" sub="Abonnements TV et cartes cadeaux." />
    <section className="card cb-form"><Err m={e || d.error} />
      {!items.length && !d.loading && <Empty title="Aucune commande" />}
      {items.map(o => <article key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{o.title}{o.bouquet ? ' · ' + o.bouquet : ''}</b><TvState s={o.status} /></div>
        <small className="mut">{o.kind === 'gift' ? 'Carte cadeau' : 'Abonnement TV'} · {countryName(o.country)}{o.subscriber ? ' · abonné ' + o.subscriber : ''} · {new Date(o.createdAtMs).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</small>
        <span>{o.localAmount} {o.localCurrency} · total {money(o.priceUnits)} (dont frais {money(o.providerFeeUnits + o.feeUnits)})</span>
        <small className="mut" style={{ overflowWrap: 'anywhere' }}>Référence {o.id.split('_').pop()}</small>
        {(o.hasCode || (o.kind === 'gift' && o.status === 'awaiting_delivery')) && <Code id={o.id} />}
        {o.status === 'successful' && <div><button className="btn sm" onClick={() => { setE(''); downloadFile(`/api/tv/orders/${encodeURIComponent(o.id)}/receipt`).catch(x => setE(msg(x))); }}>Reçu</button></div>}
      </article>)}
      {pages > 1 && <div className="pager"><span>Page {page}/{pages}</span><span style={{ display: 'flex', gap: 6 }}><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button><button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivant</button></span></div>}
    </section></div>;
}
