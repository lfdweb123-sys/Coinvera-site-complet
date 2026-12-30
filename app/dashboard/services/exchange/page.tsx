'use client';
import { useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';

const STATUS: Record<string, [string, string]> = { pending: ['warn', 'En attente'], processing: ['info', 'En cours'], completed: ['ok', 'Terminé'], failed: ['bad', 'Échoué'], cancelled: ['bad', 'Annulé'], refunded: ['info', 'Remboursé'] };
export default function Exchange() {
  const d = useData('/api/exchange'), [e, setE] = useState(''), [busy, setBusy] = useState('');
  const open = async (side: 'BUY' | 'SELL') => { setE(''); setBusy(side); try { window.location.href = (await api('/api/exchange', { method: 'POST', body: JSON.stringify({ side }) })).url; } catch (x) { setE(msg(x)); setBusy(''); } };
  const items: any[] = d.data?.items ?? [];
  return <div className="stack"><PageHead title="Échange crypto" sub="Achat et vente de cryptomonnaies avec Transak." />
    <section className="card cb-form"><Err m={e || d.error} />
      {d.data && !d.data.enabled ? <Empty title="Ce service n’est pas encore activé." /> : <>
        <p className="mut" style={{ margin: 0 }}>Le taux, les frais, le montant reçu et les moyens de paiement de votre pays s’affichent chez Transak avant de confirmer. Une vérification d’identité peut être demandée. Votre solde Coinvera n’est pas utilisé.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button className="btn p" disabled={!d.data || !!busy} onClick={() => open('BUY')}>{busy === 'BUY' ? 'Ouverture…' : 'Acheter'}</button><button className="btn" disabled={!d.data || !!busy} onClick={() => open('SELL')}>{busy === 'SELL' ? 'Ouverture…' : 'Vendre'}</button></div></>}
    </section>
    <section className="card cb-form"><h2>Historique</h2>
      {!items.length && !d.loading && <Empty title="Aucun échange" />}
      {items.map(o => <article key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{o.side === 'BUY' ? 'Achat' : 'Vente'} {o.cryptoCurrency}</b><span className={'badge ' + (STATUS[o.status]?.[0] ?? 'info')}>{STATUS[o.status]?.[1] ?? o.status}</span></div>
        <span>{o.fiatAmount ?? '—'} {o.fiatCurrency} · {o.cryptoAmount ?? '—'} {o.cryptoCurrency}{o.totalFee != null ? ` · frais ${o.totalFee} ${o.fiatCurrency}` : ''}</span>
        <small className="mut" style={{ overflowWrap: 'anywhere' }}>{new Date(o.createdAtMs).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {o.id}</small>
      </article>)}
    </section></div>;
}
