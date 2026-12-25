'use client';
import { useState } from 'react';
import { Activity, Banknote, Download, ReceiptText } from 'lucide-react';
import DataTable from '@/components/DataTable';
import { PageHead, Stat, usd } from '@/components/Bits';
import { api, downloadFile, msg, useData } from '@/lib/client';

const day = (date: Date) => date.toISOString().slice(0, 10);
const currency = (amount: number, code: string) => {
  try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${amount.toLocaleString('fr-FR')} ${code || ''}`.trim(); }
};
const totalText = (totals: Record<string, number> = {}) => Object.entries(totals).filter(([, value]) => value !== 0).map(([code, value]) => currency(value, code)).join(' · ') || '—';
const SOURCES = [['all', 'Toutes les sources'], ['payments', 'Paiements marchands'], ['withdrawals', 'Retraits'], ['cards', 'Cartes'], ['esim', 'eSIM'], ['numbers', 'Numéros virtuels'], ['sms', 'Vérifications SMS'], ['messaging', 'WhatsApp'], ['services', 'Services'], ['caisse', 'Caisse · commandes'], ['subscriptions', 'Caisse · abonnements'], ['other', 'Autres']] as const;

export default function CommissionsPage() {
  const today = day(new Date()), thirtyDaysAgo = day(new Date(Date.now() - 29 * 86400_000));
  const [from, setFrom] = useState(thirtyDaysAgo), [to, setTo] = useState(today), [source, setSource] = useState('all');
  const [applied, setApplied] = useState({ from: thirtyDaysAgo, to: today, source: 'all' });
  const [error, setError] = useState(''), [exporting, setExporting] = useState(false);
  const query = new URLSearchParams({ from: applied.from, to: applied.to, source: applied.source }).toString();
  const { data, loading, error: loadError } = useData(`/api/admin/commissions?${query}`);
  const summary = data?.summary ?? {}, items: any[] = data?.items ?? [];
  const apply = (e: React.FormEvent) => { e.preventDefault(); setApplied({ from, to, source }); setError(''); };
  const exportCsv = async () => {
    setExporting(true); setError('');
    try { await downloadFile(`/api/admin/commissions?${query}&format=csv`); }
    catch (e) { setError(msg(e)); }
    finally { setExporting(false); }
  };
  const cols = [
    { key: 'date', label: 'Date', render: (x: any) => new Date(x.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' },
    { key: 'sourceLabel', label: 'Source' },
    { key: 'description', label: 'Détail', render: (x: any) => <span title={x.description}>{x.description}</span> },
    { key: 'merchantId', label: 'Marchand', render: (x: any) => x.merchantId ? <code>{x.merchantId}</code> : '—' },
    { key: 'reference', label: 'Référence', render: (x: any) => <code>{x.reference}</code> },
    { key: 'amount', label: 'Montant', right: true, render: (x: any) => <b>{x.kind === 'net' && x.amount > 0 ? '+' : ''}{currency(x.amount, x.currency)}</b> },
    { key: 'kind', label: 'Comptabilisation', render: (x: any) => <span className="badge">{x.kind === 'net' ? (x.amount < 0 ? 'Remboursement net' : 'Revenu net') : x.kind === 'gross_fee' ? 'Frais bruts' : 'Revenu brut'}</span> },
  ];
  return <div className="stack">
    <PageHead title="Commissions" sub="Revenus réels du registre, remboursements et frais bruts de la Caisse, suivis séparément." />
    {(loadError || error) && <div className="err" role="alert">{loadError || error}</div>}
    <form className="card" onSubmit={apply} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'end' }}>
      <label className="mut" style={{ display: 'grid', gap: 4 }}>Du<input className="in" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
      <label className="mut" style={{ display: 'grid', gap: 4 }}>Au<input className="in" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
      <label className="mut" style={{ display: 'grid', gap: 4 }}>Source<select className="in" value={source} onChange={e => setSource(e.target.value)}>{SOURCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <button className="btn p" type="submit" disabled={loading}>Appliquer</button>
      <button className="btn" type="button" onClick={exportCsv} disabled={exporting || loading}><Download size={15} /> {exporting ? 'Export…' : 'Exporter tout en CSV'}</button>
    </form>
    <div className="g4">
      <Stat icon={Banknote} label="Revenu net du registre · USD" value={loading ? '…' : usd(summary.netUsd)} />
      <Stat icon={ReceiptText} label="Frais bruts Caisse · commandes" value={loading ? '…' : totalText(summary.grossCaisse)} />
      <Stat icon={Activity} label="Abonnements Caisse · brut" value={loading ? '…' : totalText(summary.grossSubscriptions)} />
      <Stat icon={ReceiptText} label="Opérations de revenu" value={loading ? '…' : Number(data?.count ?? 0).toLocaleString('fr-FR')} />
    </div>
    <div className="card">
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Revenus nets par source</h2>
      <p className="mut">Ces montants sont extraits des écritures signées sur le compte de revenu Coinvera. Les débits (remboursements) diminuent le total.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {Object.entries(summary.bySource ?? {}).map(([key, row]: [string, any]) => <div key={key} className="card flat" style={{ padding: '10px 14px' }}><b>{SOURCES.find(([id]) => id === key)?.[1] ?? key}</b><div>{usd(row.netUsd)} · {row.count} opération{row.count === 1 ? '' : 's'}</div></div>)}
        {!loading && !Object.keys(summary.bySource ?? {}).length && <span className="mut">Aucun revenu net sur la période.</span>}
      </div>
    </div>
    <DataTable loading={loading} rows={items} empty="Aucune commission sur cette période" emptyHint="Élargis la période ou choisis une autre source." cols={cols} />
    {data?.truncated && <p className="mut">L’historique affiché est limité aux 250 opérations les plus récentes. L’export CSV contient toutes les opérations de la période.</p>}
    <p className="mut">Les frais bruts de la Caisse incluent les frais prélevés par les prestataires et ne sont donc pas assimilés au revenu net. Les abonnements sont aussi affichés en brut faute de coût prestataire historique enregistré.</p>
  </div>;
}
