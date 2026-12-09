'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Phone } from 'lucide-react';
import { useData } from '@/lib/client';
import { day, Empty, PageHead, Stat } from '@/components/Bits';
import DataTable from '@/components/DataTable';
import { CopyBtn } from '@/components/CopyBtn';
// Tous les numéros commandés ou loués, tous services confondus (SMSPVA, WhatsApp & Telegram, ProxNum).
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SRC = [['', 'Tous'], ['smspva', 'SMSPVA'], ['smspva_rental', 'SMSPVA location'], ['whatsapp_telegram', 'WhatsApp & Telegram'], ['proxnum', 'ProxNum']] as const;
const STAT = [['', 'Tous les statuts'], ['active', 'Actifs'], ['pending', 'En cours'], ['done', 'Terminés'], ['failed', 'Remboursés']] as const;
const BADGE: Record<string, string> = { pending: 'warn', active: 'ok', done: 'info', failed: 'info' };
export default function MesNumeros() {
  const [page, setPage] = useState(1), [src, setSrc] = useState(''), [st, setSt] = useState('');
  const d = useData(`/api/mes-numeros?page=${page}&size=15${src ? `&source=${src}` : ''}${st ? `&status=${st}` : ''}`);
  return <div className="stack"><PageHead title="Mes numéros" sub="Toutes vos commandes et locations de numéros, tous services confondus." />
    <div className="g4"><Stat icon={Phone} label="Numéros commandés" value={String(d.data?.counts?.all ?? 0)} /><Stat icon={Phone} label="Numéros actifs" value={String(d.data?.counts?.active ?? 0)} /></div>
    <div className="tabs" role="tablist" aria-label="Fournisseur">{SRC.map(([k, l]) => <button key={k} role="tab" aria-selected={src === k} className={src === k ? 'on' : ''} onClick={() => { setSrc(k); setPage(1); }}>{l}</button>)}</div>
    <div className="tabs" role="tablist" aria-label="Statut">{STAT.map(([k, l]) => <button key={k} role="tab" aria-selected={st === k} className={st === k ? 'on' : ''} onClick={() => { setSt(k); setPage(1); }}>{l}</button>)}</div>
    {!d.loading && !d.data?.items?.length ? <Empty title="Aucun numéro" hint="Vos numéros commandés ou loués apparaîtront ici." /> :
      <DataTable loading={d.loading} rows={d.data?.items ?? []} empty="Aucun numéro" server={{ total: d.data?.total ?? 0, page, size: 15, onPage: setPage }} cols={[
        { key: 'typeLabel', label: 'Type' }, { key: 'service', label: 'Service', render: (o: any) => [o.service, o.country].filter(Boolean).join(' · ') || '—' },
        { key: 'phone', label: 'Numéro', render: (o: any) => o.phone ? <span className="mono">{o.phone} <CopyBtn value={o.phone} /></span> : '—' }, { key: 'code', label: 'Code / SMS', render: (o: any) => o.code ?? '—' },
        { key: 'statusLabel', label: 'Statut', render: (o: any) => <span className={`badge ${BADGE[o.status] ?? 'info'}`}>{o.statusLabel}</span> },
        { key: 'expiresAt', label: 'Échéance', render: (o: any) => o.expiresAt ? day(new Date(o.expiresAt).toISOString()) : '—' }, { key: 'createdAt', label: 'Date', render: (o: any) => o.createdAt ? day(new Date(o.createdAt).toISOString()) : '—' },
        { key: 'priceUsd', label: 'Prix', right: true, num: true, render: (o: any) => usd(o.priceUsd) }, { key: 'href', label: '', right: true, render: (o: any) => <Link className="btn sm" href={o.href}>Ouvrir</Link> }]} />}
  </div>;
}
