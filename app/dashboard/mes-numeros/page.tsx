'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CalendarClock, ChevronLeft, ChevronRight, Phone, PhoneCall } from 'lucide-react';
import { useData } from '@/lib/client';
import { day, Empty, PageHead, Stat } from '@/components/Bits';
import { CopyBtn } from '@/components/CopyBtn';
// Tous les numéros commandés ou loués, tous services confondus. Présentation en cartes : 1 colonne sur mobile, 2 sur tablette, 3 sur grand écran (jamais de défilement horizontal).
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SRC = [['', 'Tous'], ['smspva', 'WhatsApp et SMS'], ['smspva_rental', 'WhatsApp et SMS location'], ['whatsapp_telegram', 'WhatsApp et telegram 1'], ['proxnum', 'WhatsApp et telegram 2']] as const;
const STAT = [['', 'Tous les statuts'], ['active', 'Actifs'], ['pending', 'En cours'], ['done', 'Terminés'], ['failed', 'Remboursés']] as const;
const BADGE: Record<string, string> = { pending: 'warn', active: 'ok', done: 'info', failed: 'info' };
const SIZE = 12;
export default function MesNumeros() {
  const [page, setPage] = useState(1), [src, setSrc] = useState(''), [st, setSt] = useState('');
  const d = useData(`/api/mes-numeros?page=${page}&size=${SIZE}${src ? `&source=${src}` : ''}${st ? `&status=${st}` : ''}`);
  const items: any[] = d.data?.items ?? [], total = d.data?.total ?? 0, pages = Math.max(1, Math.ceil(total / SIZE));
  return <div className="stack"><PageHead title="Mes numéros" sub="Toutes vos commandes et locations de numéros, tous services confondus." />
    <div className="mn-stats"><Stat icon={Phone} label="Numéros commandés" value={String(d.data?.counts?.all ?? 0)} /><Stat icon={PhoneCall} label="Numéros actifs" value={String(d.data?.counts?.active ?? 0)} /></div>
    <div className="mn-filters">
      <div className="mn-chips" role="group" aria-label="Fournisseur">{SRC.map(([k, l]) => <button key={k} type="button" aria-pressed={src === k} className={src === k ? 'on' : ''} onClick={() => { setSrc(k); setPage(1); }}>{l}</button>)}</div>
      <div className="mn-chips" role="group" aria-label="Statut">{STAT.map(([k, l]) => <button key={k} type="button" aria-pressed={st === k} className={st === k ? 'on' : ''} onClick={() => { setSt(k); setPage(1); }}>{l}</button>)}</div>
    </div>
    {d.loading ? <div className="mn-grid">{[0, 1, 2].map(i => <div key={i} className="card skel" style={{ height: 150 }} />)}</div>
      : !items.length ? <div className="card"><Empty title="Aucun numéro" hint="Vos numéros commandés ou loués apparaîtront ici." /></div>
      : <div className="mn-grid">{items.map(o => <article key={o.source + o.id} className="card mn-card">
        <header><span className="mn-type">{o.typeLabel}</span><span className={`badge ${BADGE[o.status] ?? 'info'}`}>{o.statusLabel}</span></header>
        <h3>{[o.service, o.country].filter(Boolean).join(' · ') || 'Numéro'}</h3>
        {o.phone ? <div className="mn-phone"><span className="mono">{o.phone}</span><CopyBtn value={o.phone} /></div> : <div className="mn-phone mut">Numéro en attente</div>}
        {o.code && <div className="mn-code"><small>Code / SMS</small><span>{o.code}</span></div>}
        <dl className="mn-meta"><div><dt>Commandé le</dt><dd>{o.createdAt ? day(new Date(o.createdAt).toISOString()) : '—'}</dd></div>
          {o.expiresAt ? <div><dt><CalendarClock size={12} aria-hidden /> Échéance</dt><dd>{day(new Date(o.expiresAt).toISOString())}</dd></div> : null}
          <div><dt>Prix</dt><dd>{usd(o.priceUsd)}</dd></div></dl>
        <Link className="btn sm" href={o.href}>Ouvrir</Link>
      </article>)}</div>}
    {pages > 1 && <nav className="mn-pager" aria-label="Pagination"><button className="btn sm" aria-label="Page précédente" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><span>page {page} / {pages} · {total} numéros</span><button className="btn sm" aria-label="Page suivante" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></nav>}
  </div>;
}
