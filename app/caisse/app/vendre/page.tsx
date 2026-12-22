'use client';
import { useState } from 'react';
import { Link2, MessageCircle, Minus, Plus } from 'lucide-react';
import { api, msg } from '@/lib/client';
import { useCaisse } from '@/lib/caisse/app';
import { useApi } from '@/lib/caisse/data';
import { CLink, copy, fmt, waLink } from '@/lib/caisse/ui';
import { Head, Sheet, waWhy } from '@/lib/caisse/bits';
type Line = { key: string; name: string; price: number; qty: number };
export default function Vendre() {
  const { me, reload, toast } = useCaisse(), s = me.shop, { data } = useApi<{ items: any[] }>('/api/caisse/products');
  const [lines, setLines] = useState<Line[]>([]), [c, setC] = useState({ name: '', phone: '', email: '' }), [free, setFree] = useState({ name: '', price: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState<null | { id: string; no: number; url: string; total: number; wa: null | { sent: boolean; reason?: string; detail?: string; code?: number } }>(null);
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0), prods = (data?.items ?? []).filter(p => p.active !== false);
  const add = (key: string, name: string, price: number) => setLines(ls => ls.some(l => l.key === key) ? ls.map(l => l.key === key ? { ...l, qty: Math.min(999, l.qty + 1) } : l) : [...ls, { key, name, price, qty: 1 }]);
  const step = (key: string, d: number) => setLines(ls => ls.flatMap(l => l.key !== key ? [l] : l.qty + d < 1 ? [] : [{ ...l, qty: l.qty + d }]));
  const addFree = () => { const p = Math.round(Number(free.price)); if (!free.name.trim() || !(p > 0)) return; add('f' + Date.now(), free.name.trim(), p); setFree({ name: '', price: '' }); };
  const submit = async () => { setBusy(true); setErr(''); try { const r = await api('/api/caisse/orders', { method: 'POST', body: JSON.stringify({ customerName: c.name, customerPhone: c.phone || undefined, customerEmail: c.email || undefined, items: lines.map(l => ({ name: l.name, price: l.price, qty: l.qty })) }) }); setDone(r); reload(); } catch (e) { setErr(msg(e)); } setBusy(false); };
  const reset = () => { setLines([]); setC({ name: '', phone: '', email: '' }); setDone(null); };
  if (!s.subActive) return <><Head title="Nouvelle vente" /><div className="cx-card" style={{ display: 'grid', gap: 12 }}><p>Un abonnement actif est nécessaire pour créer des commandes.</p><div><CLink to="/app/abonnement" className="cx-btn p">Choisir une formule</CLink></div></div></>;
  const msgText = done ? `Bonjour ${c.name}, voici le lien pour régler votre commande n° ${done.no} chez ${s.name} (${fmt(done.total)} ${s.label}) : ${done.url}` : '';
  return <><Head title="Nouvelle vente" sub="Ajoutez les articles, puis envoyez le lien de paiement." />
    <div className="cx-grid2" style={{ alignItems: 'start' }}>
      <section className="cx-card" style={{ display: 'grid', gap: 14 }}><h3>Articles</h3>
        {prods.length > 0 && <div className="cx-prod">{prods.map(p => <button key={p.id} className="cx-pbtn" onClick={() => add(p.id, p.name, p.price)}><b>{p.name}</b><span className="cx-mut cx-sm">{fmt(p.price)} {s.label}</span></button>)}</div>}
        <div className="cx-form" style={{ gap: 8 }}><span className="cx-lab">Article libre</span><div className="cx-row" style={{ flexWrap: 'nowrap' }}><input className="cx-in" placeholder="Nom" value={free.name} onChange={e => setFree({ ...free, name: e.target.value })} maxLength={80} /><input className="cx-in" style={{ maxWidth: 130 }} inputMode="numeric" placeholder={`Prix (${s.label})`} value={free.price} onChange={e => setFree({ ...free, price: e.target.value.replace(/\D/g, '') })} /><button className="cx-btn" onClick={addFree} aria-label="Ajouter l’article"><Plus size={18} /></button></div></div></section>
      <section className="cx-card" style={{ display: 'grid', gap: 14 }}><h3>Panier</h3>
        {!lines.length ? <p className="cx-mut">Aucun article ajouté.</p> : <div className="cx-list">{lines.map(l => <div className="cx-item" key={l.key}><div className="cx-t"><b>{l.name}</b><span className="cx-mut cx-sm">{fmt(l.price)} {s.label}</span></div><div className="cx-qty"><button onClick={() => step(l.key, -1)} aria-label="Moins"><Minus size={14} /></button><b style={{ minWidth: 24, textAlign: 'center' }}>{l.qty}</b><button onClick={() => step(l.key, 1)} aria-label="Plus"><Plus size={14} /></button></div></div>)}</div>}
        <div className="cx-total"><span>Total</span><span>{fmt(total)} {s.label}</span></div>
        <label className="cx-lab">Nom du client<input className="cx-in" value={c.name} onChange={e => setC({ ...c, name: e.target.value })} maxLength={80} autoComplete="off" /></label>
        <label className="cx-lab">WhatsApp du client (facultatif)<input className="cx-in" inputMode="tel" value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} placeholder="+229…" /></label>
        <label className="cx-lab">E-mail du client (facultatif, pour les relances automatiques)<input className="cx-in" type="email" value={c.email} onChange={e => setC({ ...c, email: e.target.value })} /></label>
        {err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn p w" disabled={busy || !lines.length || !c.name.trim()} onClick={submit}>{busy ? 'Création…' : 'Créer la commande'}</button></section></div>
    {done && <Sheet title="Commande créée" onClose={reset}><div className="cx-okb">Commande n° {done.no} : {fmt(done.total)} {s.label}. {done.wa?.sent ? 'Le lien de paiement part automatiquement sur le WhatsApp de votre client.' : 'Envoyez le lien à votre client.'}</div>
      {done.wa && !done.wa.sent && done.wa.reason !== 'off' && <div className="cx-warnb" style={{ overflowWrap: 'anywhere' }}>Envoi automatique non effectué. {waWhy(done.wa)}</div>}
      <a className="cx-btn p w" href={waLink(c.phone, msgText)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />Envoyer sur WhatsApp</a>
      <button className="cx-btn w" onClick={async () => toast((await copy(done.url)) ? 'Lien copié' : 'Copie impossible')}><Link2 size={18} />Copier le lien</button><button className="cx-btn g w" onClick={reset}>Nouvelle vente</button></Sheet>}</>;
}
