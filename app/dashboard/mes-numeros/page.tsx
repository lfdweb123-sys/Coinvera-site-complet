'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, CircleDot, Phone, PhoneCall, RotateCcw, Smartphone } from 'lucide-react';
import { useData } from '@/lib/client';
import { day, Empty, PageHead, Stat } from '@/components/Bits';
import { CopyBtn } from '@/components/CopyBtn';
// Tous les numéros commandés ou loués, tous services confondus. Présentation en cartes : 1 colonne sur mobile, 2 sur tablette, 3 sur grand écran (jamais de défilement horizontal).
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SRC = [['', 'Tous'], ['smspva', 'Vérification SMS'], ['smspva_rental', 'Location · SMS'], ['whatsapp_telegram', 'Numéro temporaire · WhatsApp / Telegram'], ['proxnum', 'Location · WhatsApp / Telegram']] as const;
const STAT = [['', 'Tous les statuts'], ['active', 'Actifs'], ['pending', 'En cours'], ['done', 'Terminés'], ['failed', 'Remboursés']] as const;
const BADGE: Record<string, string> = { pending: 'warn', active: 'ok', done: 'info', failed: 'info' };
const SIZE = 12;
export default function MesNumeros() {
  const [page, setPage] = useState(1), [src, setSrc] = useState(''), [st, setSt] = useState('');
  const d = useData(`/api/mes-numeros?page=${page}&size=${SIZE}${src ? `&source=${src}` : ''}${st ? `&status=${st}` : ''}`);
  const items: any[] = d.data?.items ?? [], total = d.data?.total ?? 0, pages = Math.max(1, Math.ceil(total / SIZE));
  return <div className="stack"><PageHead title="Mes numéros" sub="Toutes vos commandes et locations de numéros, tous services confondus." />
    <div className="mn-stats"><Stat icon={Phone} label="Numéros commandés" value={String(d.data?.counts?.all ?? 0)} /><Stat icon={PhoneCall} label="Numéros actifs" value={String(d.data?.counts?.active ?? 0)} /></div>
    <div className="mn-filters" role="search" aria-label="Filtrer les numéros">
      <label className="mn-sel"><span className="mn-sl">Type de numéro</span><span className="mn-sw"><Smartphone size={18} aria-hidden /><select value={src} onChange={e => { setSrc(e.target.value); setPage(1); }}>{SRC.map(([k, l]) => <option key={k} value={k}>{k ? l : 'Tous les numéros'}</option>)}</select><ChevronDown size={16} aria-hidden /></span></label>
      <label className="mn-sel"><span className="mn-sl">Statut</span><span className="mn-sw"><CircleDot size={18} aria-hidden /><select value={st} onChange={e => { setSt(e.target.value); setPage(1); }}>{STAT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><ChevronDown size={16} aria-hidden /></span></label>
      {(src || st) && <button type="button" className="mn-reset" onClick={() => { setSrc(''); setSt(''); setPage(1); }}><RotateCcw size={15} aria-hidden /> Réinitialiser</button>}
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
