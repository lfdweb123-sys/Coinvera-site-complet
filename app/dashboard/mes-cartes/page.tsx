'use client';
import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Plus, Settings2, Snowflake, Flame } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead, RoundAction } from '@/components/Bits';
import ProCard from '@/components/ProCard';
import { CardDrawer, StdCardDrawer, StatusPill, money } from '@/components/ProCards';
import { Err } from '@/components/Wizard';
import DeclineNote from '@/components/DeclineNote';
import ReserveBanner from '@/components/ReserveBanner';

// Mes cartes : chaque carte achetée est affichée en carte, avec ses actions directes (afficher, recharger, geler, gérer).
// Numéro et code ne sont lus qu'à la demande, jamais stockés, et se masquent seuls après 1 minute.
const who = (c: any) => c.holderName || c.nameOnCard || '';
// Menu déroulant « Détails » : seule la carte reste visible, le statut, les statistiques d'achat et les actions s'ouvrent ici.
function Drop({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false); const id = useId();
  return <div className={'mc-dd' + (open ? ' open' : '')}><button type="button" className="mc-dt" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>Détails et actions {open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}</button>{open && <div id={id} className="mc-db">{children}</div>}</div>;
}
function Tile({ c, billing, canTopup, onTopup, onManage, onChange }: { c: any; billing?: string; canTopup: boolean; onTopup: () => void; onManage: () => void; onChange: () => void }) {
  const [shown, setShown] = useState<any>(null), [busy, setBusy] = useState(false), [e, setE] = useState(''), [cp, setCp] = useState('');
  const act = (action: string) => api(`/api/scarab/cards/${c.id}/action`, { method: 'POST', body: JSON.stringify({ action }) });
  const run = async (f: () => Promise<any>) => { setE(''); setBusy(true); try { await f(); } catch (x) { setE(msg(x)); } setBusy(false); };
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(null), 60_000); return () => clearTimeout(t); }, [shown]);
  const det = shown?.type === 'details' ? shown : null, frozen = c.status === 'frozen', live = c.status === 'active' || frozen;
  const copy = (t: string, k: string) => { navigator.clipboard?.writeText(t).then(() => { setCp(k); setTimeout(() => setCp(''), 1500); }).catch(() => {}); };
  return <article className="mc-t" aria-label={`Carte ${who(c)} se terminant par ${c.last4 ?? ''}`}>
    <button type="button" className="mc-card" aria-label={`Ouvrir la carte se terminant par ${c.last4 ?? ''}`} onClick={onManage}><ProCard product={c.productName} name={det?.name || who(c) || null} last4={c.last4} frozen={frozen} expiry={det ? det.expiry : c.expiry} pan={det?.pan ?? null} cvv={det?.cvv ?? null} /></button>
    <Drop><div className="mc-top"><StatusPill s={c.status} /><span className="mut mc-bal">Solde <b>{money(c.balance ?? 0)}</b></span></div>
    {live && billing && (() => { const ad = billing.split('\n').map(l => l.trim()).filter(Boolean).join(', '); return <div className="mc-ad"><div><span>Adresse de facturation</span><address>{ad}</address></div><button type="button" className="dw-cp" aria-label="Copier l’adresse de facturation" title="Copier l’adresse" onClick={() => copy(ad, 'a')}>{cp === 'a' ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}</button></div>; })()}
    {det && <div className="mc-cp"><button type="button" className="btn sm" onClick={() => copy(String(det.pan ?? '').replace(/\D/g, ''), 'p')}>{cp === 'p' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} Numéro</button><button type="button" className="btn sm" onClick={() => copy(String(det.expiry ?? ''), 'e')}>{cp === 'e' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} Expiration</button><button type="button" className="btn sm" onClick={() => copy(String(det.cvv ?? ''), 'c')}>{cp === 'c' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} CVV</button></div>}
    <div className="mc-st"><div><span>Recharges ce mois-ci</span><b>{money(c.topupMonth ?? 0)}</b></div><div><span>Dépenses ce mois-ci</span><b>{c.spentMonth != null ? money(c.spentMonth) : '—'}</b></div></div>
    {live ? <div className="mc-act">
      {c.status === 'active' && (det ? <button type="button" className="btn" onClick={() => setShown(null)}><EyeOff size={16} aria-hidden /> Masquer</button> : <button type="button" className="btn p" disabled={busy} onClick={() => run(async () => setShown(await act('details')))}><Eye size={16} aria-hidden /> Afficher la carte</button>)}
      <button type="button" className="btn" disabled={!canTopup || frozen || busy} title={!canTopup ? 'Déposez du solde avant de recharger' : frozen ? 'Dégelez la carte pour la recharger' : undefined} onClick={onTopup}><Plus size={16} aria-hidden /> Recharger</button>
      <button type="button" className="btn soft" disabled={busy} onClick={() => run(async () => { await act(frozen ? 'unfreeze' : 'freeze'); onChange(); })}>{frozen ? <Flame size={16} aria-hidden /> : <Snowflake size={16} aria-hidden />} {frozen ? 'Dégeler' : 'Geler'}</button>
      <button type="button" className="btn soft" onClick={onManage}><Settings2 size={16} aria-hidden /> Gérer</button></div>
      : <p className="mut" role="status" style={{ margin: 0 }}>{c.status === 'pending' ? 'Carte en cours de création : disponible dans quelques instants.' : 'Cette carte n’est plus utilisable.'}</p>}
    <Err m={e} /></Drop></article>;
}
// Cartes virtuelles standard : même présentation ; les détails s'ouvrent dans la vue sécurisée du fournisseur (intégrée, retirée après 1 minute).
const STD: Record<string, string> = { issuing: 'pending', closed: 'terminated', suspended: 'frozen' };
function StdTile({ c, canTopup, onTopup, onManage, onChange }: { c: any; canTopup: boolean; onTopup: () => void; onManage: () => void; onChange: () => void }) {
  const [url, setUrl] = useState(''), [raw, setRaw] = useState<any>(null), [busy, setBusy] = useState(false), [e, setE] = useState(''), [cp, setCp] = useState('');
  const run = async (f: () => Promise<any>) => { setE(''); setBusy(true); try { await f(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const hide = () => { setUrl(''); setRaw(null); }, copy = (t: string, k: string) => { navigator.clipboard?.writeText(t).then(() => { setCp(k); setTimeout(() => setCp(''), 1500); }).catch(() => {}); };
  // Selon la carte, le prestataire renvoie les données brutes (affichées SUR la carte) ou seulement une vue sécurisée intégrée ; rien n'est conservé, tout est retiré après 1 minute.
  const reveal = () => run(async () => { const r = await api(`/api/cards/${c.id}/reveal`, { method: 'POST' }); setUrl(r.revealUrl ?? ''); setRaw(r.pan ? { pan: r.pan, cvv: r.cvv ?? null, expiry: r.expiry ?? null } : null); });
  useEffect(() => { if (!url && !raw) return; const t = setTimeout(hide, 60_000); return () => clearTimeout(t); }, [url, raw]);
  const st = STD[c.status] ?? c.status, frozen = st === 'frozen', live = st === 'active' || frozen, secure = /^https:\/\//.test(url);
  return <article className="mc-t" aria-label={`Carte virtuelle se terminant par ${c.last4 ?? ''}`}>
    {secure ? <iframe src={url} title="Détails de la carte" referrerPolicy="no-referrer" allow="clipboard-write" className="dw-sv" /> : <button type="button" className="mc-card" aria-label={`Ouvrir la carte se terminant par ${c.last4 ?? ''}`} onClick={onManage}><ProCard product={c.productName} name={c.holderName || c.nameOnCard || null} last4={c.last4} frozen={frozen} expiry={raw?.expiry ?? null} pan={raw?.pan ?? null} cvv={raw?.cvv ?? null} /></button>}
    <Drop><div className="mc-top"><StatusPill s={st} /><span className="mut mc-bal">Solde <b>{c.balance != null ? money(c.balance) : '—'}</b></span></div>
    {raw && <div className="mc-cp"><button type="button" className="btn sm" onClick={() => copy(String(raw.pan ?? '').replace(/\D/g, ''), 'p')}>{cp === 'p' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} Numéro</button><button type="button" className="btn sm" onClick={() => copy(String(raw.expiry ?? ''), 'e')}>{cp === 'e' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} Expiration</button><button type="button" className="btn sm" onClick={() => copy(String(raw.cvv ?? ''), 'c')}>{cp === 'c' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} CVV</button></div>}
    <div className="mc-st"><div><span>Recharges ce mois-ci</span><b>{money(c.topupMonth ?? 0)}</b></div><div><span>Dépenses ce mois-ci</span><b>{c.spentMonth != null ? money(c.spentMonth) : '—'}</b></div></div>
    {live ? <div className="mc-act">
      {st === 'active' && (secure || raw ? <button type="button" className="btn" onClick={hide}><EyeOff size={16} aria-hidden /> Masquer</button> : <button type="button" className="btn p" disabled={busy} onClick={reveal}><Eye size={16} aria-hidden /> Afficher la carte</button>)}
      <button type="button" className="btn" disabled={!canTopup || frozen || c.closing || busy} title={!canTopup ? 'Rechargez votre crédit cartes avant de recharger' : frozen ? 'Dégelez la carte pour la recharger' : undefined} onClick={onTopup}><Plus size={16} aria-hidden /> Recharger</button>
      <button type="button" className="btn soft" disabled={busy || c.closing} onClick={() => run(async () => { await api(`/api/cards/${c.id}/freeze`, { method: 'POST', body: JSON.stringify({ action: frozen ? 'unfreeze' : 'freeze' }) }); onChange(); })}>{frozen ? <Flame size={16} aria-hidden /> : <Snowflake size={16} aria-hidden />} {frozen ? 'Dégeler' : 'Geler'}</button>
      <button type="button" className="btn soft" onClick={onManage}><Settings2 size={16} aria-hidden /> Gérer</button></div>
      : <p className="mut" role="status" style={{ margin: 0 }}>{st === 'pending' ? 'Carte en cours de création : disponible dans quelques instants.' : 'Cette carte n’est plus utilisable.'}</p>}
    <Err m={e} /></Drop></article>;
}
export default function MesCartes() {
  const d = useData('/api/scarab'), pr = useData('/api/scarab/products'), sd = useData('/api/cards'), sp = useData('/api/cards/products'), r = useRouter(); const [m, setM] = useState<any>(null); const reload = d.reload;
  const reloadStd = sd.reload; useEffect(() => { const t = setInterval(() => { if (!document.hidden) { reload(); reloadStd(); } }, 30000); return () => clearInterval(t); }, [reload, reloadStd]);
  const close = useCallback(() => setM(null), []); const x = d.data, products = pr.data?.products ?? [], prod = (id: string) => products.find((p: any) => p.id === id);
  const spend = x ? Number(x.balance) + Number(x.credit ?? 0) : 0, can = (c: any) => spend >= Number(prod(c.productId)?.minRecharge ?? 5);
  const sx = sd.data, sprod = (code: string) => (sp.data?.products ?? []).find((p: any) => p.code === code), stdNoFunds = !sx || !(Number(sx.credit ?? 0) + Number(sx.balance ?? 0) > 0);
  const stdCards: any[] = (sx?.cards ?? []).filter((c: any) => c.status !== 'closed' && c.status !== 'failed').map((c: any) => ({ ...c, productName: sprod(c.productCode)?.title ?? 'Carte virtuelle' }));
  if (d.error && !x) return <><PageHead title="Mes cartes" /><p className="err" role="alert">{d.error}</p></>;
  const cards: any[] = (x?.cards ?? []).filter((c: any) => c.status !== 'terminated' && c.status !== 'failed');
  return <>
    <PageHead title="Mes cartes" sub="Vos cartes virtuelles standard et Virtuals cards pro : affichez, rechargez et gérez chaque carte directement."><RoundAction icon={Plus} label="carte standard" href="/dashboard/cards" /><RoundAction icon={Plus} label="carte pro" href="/dashboard/carte-pro?new=1" primary /></PageHead>
    <ReserveBanner />
    <DeclineNote />
    {(cards.length > 0 || stdCards.length > 0) && (() => { const all = [...cards, ...stdCards], sum = (f: (c: any) => unknown) => all.reduce((a, c) => a + Number(f(c) ?? 0), 0); return <section className="mc-hero" aria-label="Résumé de vos cartes"><div className="mc-hm"><span>Solde total sur vos cartes</span><b>{money(sum(c => c.balance))}</b></div>
      <div className="mc-hs"><div><span>Cartes</span><b>{all.length}</b></div><div><span>Recharges du mois</span><b>{money(sum(c => c.topupMonth))}</b></div><div><span>Dépenses du mois</span><b>{money(sum(c => c.spentMonth))}</b></div></div></section>; })()}
    {!x && !sx ? <p className="mut" role="status">Chargement…</p> : !cards.length && !stdCards.length ? <Empty title="Aucune carte pour le moment" hint="Achetez votre première carte depuis Virtuals cards pro ou Virtuals cards standard." /> : <>
      {(cards.length > 0 || stdCards.length > 0) && <section aria-labelledby="mc-pro"><div className="mc-h"><h2 id="mc-pro">Virtuals cards pro</h2><span className="mc-n">{cards.length}</span><Link href="/dashboard/carte-pro" className="mc-l">Ouvrir la page</Link></div>
        {cards.length ? <div className="mc-g">{cards.map(c => <Tile key={c.id} c={c} billing={x?.billingAddress} canTopup={can(c)} onTopup={() => r.push(`/dashboard/carte-pro?topup=${c.id}`)} onManage={() => setM(c)} onChange={reload} />)}</div> : <p className="mut">Aucune carte pro.</p>}</section>}
      <section aria-labelledby="mc-std" style={{ marginTop: 28 }}><div className="mc-h"><h2 id="mc-std">Cartes virtuelles standard</h2><span className="mc-n">{stdCards.length}</span><Link href="/dashboard/cards" className="mc-l">Ouvrir la page</Link></div>
        {stdCards.length ? <div className="mc-g">{stdCards.map(c => <StdTile key={c.id} c={c} canTopup={!stdNoFunds} onTopup={() => r.push(`/dashboard/cards?topup=${c.id}`)} onManage={() => setM({ std: true, ...c })} onChange={reloadStd} />)}</div> : <p className="mut">Aucune carte standard.</p>}</section></>}
    {m?.std && (() => { const fc = stdCards.find(k => k.id === m.id) ?? m; return <StdCardDrawer c={fc} canTopup={!stdNoFunds} onClose={close} onChange={reloadStd} onTopup={(k: any) => r.push(`/dashboard/cards?topup=${k.id}`)} />; })()}
    {m && !m.std && (() => { const fc = cards.find(k => k.id === m.id) ?? m; return <CardDrawer c={fc} billing={x?.billingAddress} canTopup={can(fc)} onClose={close} onChange={reload} onTopup={(k: any) => r.push(`/dashboard/carte-pro?topup=${k.id}`)} />; })()}
  </>;
}
