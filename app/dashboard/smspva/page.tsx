'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Clock, MessageCircle, Phone, RefreshCw, Trash2, Undo2, Wallet, X } from 'lucide-react';
import { useConfirm } from '@/components/Confirm';
import { CopyRow } from '@/components/CopyBtn';
import { api, msg, useData } from '@/lib/client';
import { day, Empty, PageHead, Stat } from '@/components/Bits';
import DataTable from '@/components/DataTable';
import { useBulk, oneDayOld } from '@/components/Bulk';
import { Err } from '@/components/Wizard';
import Combo from '@/components/Combo';
import TopupModal from '@/components/TopupModal';
import SmspvaRent from '@/components/SmspvaRent';
// Numéros de vérification SMSPVA (tous les services et pays de l'Activation V2), payés uniquement avec le solde disponible. Le prix est recalculé côté serveur à l'achat.
const usd = (n: number | string | null | undefined) => n == null || n === '' || isNaN(Number(n)) ? '—' : Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const newRef = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/-/g, '').slice(0, 32);
const ST: Record<string, string> = { reserved: 'Achat en cours', review: 'Vérification', preparing: 'Préparation du numéro', waiting: 'En attente du code', received: 'Code reçu', failed: 'Remboursé' };
const BADGE: Record<string, string> = { reserved: 'warn', review: 'warn', preparing: 'warn', waiting: 'warn', received: 'ok', failed: 'info' };
const REASON: Record<string, string> = { admin_refund: 'Commande remboursée par le support.', user_cancel: 'Annulation acceptée.', timeout: 'Aucun code reçu dans le délai.', number_used: 'Numéro signalé comme inutilisable.', order_closed: 'Commande clôturée.', purchase_not_found: 'L’achat n’a pas abouti.', no_free_phones: 'Aucun numéro libre.', reuse_unavailable: 'Ce numéro ne peut pas être racheté.' };
const VOICE = [{ value: '0', label: 'Code par SMS' }, { value: '1', label: 'Identifiant d’appelant (caller-ID)' }, { value: '2', label: 'Appel vocal' }];
const live = (o: any) => ['reserved', 'review', 'preparing', 'waiting'].includes(o.status);
function useGet<T = any>(path: string | null) {
  const [d, setD] = useState<T | null>(null), [e, setE] = useState(''), [l, setL] = useState(false);
  useEffect(() => { if (!path) { setD(null); setE(''); return; } let stop = false; setL(true); setE(''); api(path).then(r => !stop && setD(r)).catch(x => !stop && (setE(msg(x)), setD(null))).finally(() => !stop && setL(false)); return () => { stop = true; }; }, [path]);
  return { d, e, l };
}
function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((to - now) / 1000)); return <span>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}
function Order({ first, onChange, onNew }: { first: any; onChange?: () => void; onNew?: (o: any) => void }) {
  const [o, setO] = useState(first), [e, setE] = useState(''), [busy, setBusy] = useState(false); const t = useRef<any>(null);
  useEffect(() => setO(first), [first.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let stop = false; const tick = async () => { try { const r = await api(`/api/smspva/orders/${o.id}`); if (stop) return; setO(r); if (!live(r)) { onChange?.(); return; } } catch { /* on réessaie */ } t.current = setTimeout(tick, 4000); };
    if (live(o)) t.current = setTimeout(tick, 3000); return () => { stop = true; clearTimeout(t.current); };
  }, [o.id, live(o)]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (path: string, body?: unknown, fresh?: boolean) => { setE(''); setBusy(true); try { const r = await api(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }); if (fresh) onNew?.(r); else setO(r); onChange?.(); } catch (x) { setE(msg(x)); } finally { setBusy(false); } };
  return <div className="card stack" style={{ gap: 12 }}>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><b>{o.serviceName} · {o.countryName}</b><span className={'badge ' + (BADGE[o.status] ?? 'info')}>{ST[o.status] ?? o.status}</span><span className="mut" style={{ marginLeft: 'auto' }}>{usd(o.priceUsd)}</span></div>
    {o.status === 'reserved' && <p className="mut" role="status">Achat en cours… votre numéro apparaît dans quelques instants.</p>}
    {o.status === 'review' && <p className="mut" role="status">Vérification en cours : le résultat de votre achat est en cours de confirmation. Vos fonds sont protégés : ils seront réglés ou remis sur votre solde automatiquement.</p>}
    {o.status === 'preparing' && <p className="mut" role="status">Le numéro est en cours de préparation, quelques secondes…</p>}
    {o.phone && <CopyRow label="Numéro" value={o.phone} mono />}
    {o.status === 'waiting' && <>
      <p className="mut" role="status"><Clock size={14} style={{ verticalAlign: -2 }} /> En attente du code… (actualisation automatique) {o.expiresAt ? <>Il reste <b><Countdown to={o.expiresAt} /></b>.</> : null}</p>
      <p className="mut" style={{ margin: 0, fontSize: 13.5 }}>Saisissez ce numéro dans {o.serviceName}, demandez le code{o.voice === 2 ? ' par appel' : o.voice === 1 ? ' (identifiant d’appelant)' : ' par SMS'}, il apparaîtra ici.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button className="btn" disabled={busy} onClick={() => act(`/api/smspva/orders/${o.id}/cancel`)}><X size={15} /> Annuler et être remboursé</button>
        <button className="btn" disabled={busy} onClick={() => act(`/api/smspva/orders/${o.id}/report`)}><Undo2 size={15} /> Numéro inutilisable</button></div></>}
    {o.status === 'received' && <><div className="kv"><div>Code <b style={{ fontSize: 28, letterSpacing: 2 }}>{o.code || '—'}</b></div>{o.smsText ? <div className="mut">{o.smsText}</div> : null}</div>{o.code ? <CopyRow label="Copier le code" value={o.code} mono /> : null}
      {o.canReuse && <div><button className="btn" disabled={busy} onClick={() => act(`/api/smspva/orders/${o.id}/reuse`, { ref: newRef() }, true)}><RefreshCw size={15} /> Racheter ce numéro ({usd(o.reusePriceUsd ?? o.priceUsd)})</button></div>}</>}
    {o.status === 'failed' && <p className="okm" role="status">{REASON[o.error ?? ''] ?? 'La commande n’a pas abouti.'} {usd(o.priceUsd)} ont été remis sur votre solde.{o.providerError && <><br />Réponse de SMSPVA : <code style={{ wordBreak: 'break-word' }}>{o.providerError}</code></>}</p>}
    <Err m={e} /></div>;
}
function Buy({ avail, onOrder, onTopup }: { avail: number; onOrder: (o: any) => void; onTopup: () => void }) {
  const [voice, setVoice] = useState('0'), [service, setService] = useState(''), [country, setCountry] = useState(''), [operator, setOperator] = useState('any');
  const svc = useGet<any>(`/api/smspva/catalog?voice=${voice}`), cty = useGet<any>(service ? `/api/smspva/catalog?service=${encodeURIComponent(service)}&voice=${voice}` : null);
  const av = useGet<any>(service && country ? `/api/smspva/availability?service=${encodeURIComponent(service)}&country=${country}${operator !== 'any' ? `&operator=${encodeURIComponent(operator)}` : ''}` : null);
  const [e, setE] = useState(''), [pe, setPe] = useState(''), [busy, setBusy] = useState(false), [ref, setRef] = useState(newRef);
  const sOpts = useMemo(() => (svc.d?.services ?? []).map((s: any) => ({ value: s.code, label: s.name, hint: `${s.countries} pays` })), [svc.d]);
  const cOpts = useMemo(() => (cty.d?.countries ?? []).map((c: any) => ({ value: c.country, label: c.name, hint: usd(c.priceUsd) })), [cty.d]);
  const oOpts = useMemo(() => [{ value: 'any', label: 'Tous les opérateurs (recommandé)' }, ...(av.d?.operators ?? []).map((o: any) => ({ value: o.name, label: o.name, hint: `${o.count >= 9999 ? 'stock important' : o.count.toLocaleString('fr-FR') + ' numéros'}${o.rating != null ? ` · note ${o.rating}` : ''}` }))], [av.d]);
  const price = av.d?.priceUsd, soldOut = !!av.d && av.d.total < 1, enough = price != null && avail >= Number(price), ready = !!service && !!country && !!av.d && !soldOut;
  const buy = async () => { setE(''); setPe(''); setBusy(true); try { const o = await api('/api/smspva/orders', { method: 'POST', body: JSON.stringify({ ref, service, country, ...(operator !== 'any' ? { operator } : {}), ...(voice !== '0' ? { voice: Number(voice) } : {}) }) }); setRef(newRef()); onOrder(o); } catch (x: any) { setE(msg(x)); setPe(x?.providerError ?? ''); } finally { setBusy(false); } };
  return <div className="pxg"><div className="card stack" style={{ gap: 16 }}>
    <p className="mut" style={{ margin: 0 }}>C’est une <b>vérification</b> : un numéro temporaire qui reçoit le code demandé. Ce n’est pas un numéro à conserver. Si aucun code n’arrive ou si vous annulez, vous êtes remboursé aussitôt.</p>
    <Combo label="Type de réception" value={voice} options={VOICE} onChange={v => { setVoice(v); setService(''); setCountry(''); setOperator('any'); }} />
    <Combo label="Service" value={service} options={sOpts} loading={svc.l} placeholder="Choisir un service…" emptyText="Aucun service disponible pour le moment" onChange={v => { setService(v); setCountry(''); setOperator('any'); }} /><Err m={svc.e} />
    {service && <Combo label="Pays" value={country} options={cOpts} loading={cty.l} placeholder="Choisir un pays…" emptyText="Aucun pays disponible pour ce service" onChange={v => { setCountry(v); setOperator('any'); }} />}<Err m={cty.e} />
    {soldOut && <p className="err" role="alert">Aucun numéro libre pour ce pays pour le moment : choisissez-en un autre.</p>}
    {av.d && !soldOut && av.d.operators.length > 1 && <Combo label="Opérateur" value={operator} options={oOpts} onChange={setOperator} />}</div>
    <div className="card pxs stack" style={{ gap: 14 }}><h3 style={{ margin: 0 }}>Récapitulatif</h3>
      <div className="kv"><div>Service <b>{sOpts.find((s: any) => s.value === service)?.label ?? '—'}</b></div><div>Pays <b>{cOpts.find((c: any) => c.value === country)?.label ?? '—'}</b></div>{operator !== 'any' && <div>Opérateur <b>{operator}</b></div>}
        <div className="tot">Total à payer <b>{price != null ? usd(price) : '—'}</b></div><div className="mut">Solde disponible : {usd(avail)}</div></div>
      {ready && !enough && <p className="err" role="alert">Solde disponible insuffisant pour cet achat. Rechargez votre solde pour continuer.</p>}<Err m={e} />{pe && <p className="mut" role="status" style={{ fontSize: 13, wordBreak: 'break-word' }}>Réponse de SMSPVA : <code>{pe}</code></p>}
      {ready && !enough ? <button className="btn p lg full" onClick={onTopup}><Wallet size={16} style={{ verticalAlign: -3, marginRight: 6 }} />Recharger mon solde</button>
        : <button className="btn p lg full" disabled={busy || !ready} onClick={buy}>{busy ? 'Achat en cours…' : 'Obtenir un numéro'}</button>}
      <p className="mut" style={{ margin: 0, fontSize: 13 }}>Débité de votre solde disponible, uniquement à l’achat et seulement si vous avez les fonds. Remboursé aussitôt si le code n’arrive pas.</p></div></div>;
}
export default function Smspva() {
  const ask = useConfirm(); const [tab, setTab] = useState<'buy' | 'rent' | 'history'>('buy'), [page, setPage] = useState(1), [cur, setCur] = useState<any>(null), [open, setOpen] = useState<any>(null), [top, setTop] = useState(false);
  const curRef = useRef<HTMLDivElement>(null), bal = useData('/api/balance'), h = useData(`/api/smspva/orders?page=${page}&size=10`);
  const bulk = useBulk({ c: 'smspva_orders', mine: true, rows: h.data?.items ?? [], reload: h.reload, label: 'numéro', canDelete: (r: any) => oneDayOld(r) && (r.refunded || r.status === 'failed'), danger: 'Seuls les numéros remboursés de plus d’une journée sont supprimés.' }); const avail = Number(bal.data?.available ?? 0);
  const refresh = useCallback(() => { bal.reload(); h.reload(); }, [bal.reload, h.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (o: any) => { setCur(o); refresh(); setTimeout(() => curRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100); };
  if (h.error === msg({ message: 'smspva_disabled' })) return <div className="stack"><PageHead title="Numéros de vérification SMSPVA" sub="Numéros temporaires pour recevoir vos codes de vérification." /><Empty title="Service bientôt disponible" hint="Ce service n’est pas encore activé." /></div>;
  return <div className="stack"><PageHead title="Numéros de vérification SMSPVA" sub="Recevez le code de vérification de n’importe quel service sur un numéro temporaire, payé avec votre solde disponible." />
    <div className="g4"><Stat icon={Wallet} label="Solde disponible" value={usd(bal.data?.available)} /></div>
    <div><button className="btn btn-ctr" onClick={() => setTop(true)}><Wallet size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Recharger mon solde</button></div>
    {top && <TopupModal onClose={() => setTop(false)} onDone={() => { bal.reload(); }} />}
    <div className="tabs" role="tablist">{([['buy', 'Vérification', Phone], ['rent', 'Location', CalendarClock], ['history', 'Historique', MessageCircle]] as const).map(([k, l, I]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={15} style={{ verticalAlign: -2, marginRight: 6 }} />{l}</button>)}</div>
    {tab === 'buy' && <Buy avail={avail} onOrder={done} onTopup={() => setTop(true)} />}
    {tab === 'rent' && <SmspvaRent avail={avail} onTopup={() => setTop(true)} onChange={() => bal.reload()} />}
    {cur && tab === 'buy' && <div ref={curRef}><Order key={cur.id} first={cur} onChange={refresh} onNew={done} /></div>}
    {tab === 'history' && <>{(h.data?.items ?? []).some((o: any) => o.status === 'failed' && o.refunded) && <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn sm" onClick={async () => { if (!(await ask({ title: 'Effacer l’historique remboursé ?', message: 'Les commandes déjà remboursées disparaissent de cette liste. Votre solde et vos écritures ne changent pas.' }))) return; try { await api('/api/smspva/history', { method: 'DELETE' }); refresh(); } catch { /* réessayez */ } }}><Trash2 size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Effacer l’historique remboursé</button></div>}{open && <Order key={open.id} first={open} onChange={refresh} onNew={o => { setOpen(o); refresh(); }} />}
      {bulk.status}<DataTable loading={h.loading} rows={h.data?.items ?? []} empty="Aucun numéro pour le moment" server={{ total: h.data?.total ?? 0, page, size: 10, onPage: setPage }} toolbar={bulk.toolbar} cols={[...bulk.pre, 
        { key: 'service', label: 'Service', render: (o: any) => `${o.serviceName} · ${o.countryName}` }, { key: 'phone', label: 'Numéro', render: (o: any) => o.phone ?? '—' }, { key: 'code', label: 'Code', render: (o: any) => o.code ?? '—' },
        { key: 'status', label: 'Statut', render: (o: any) => ST[o.status] ?? o.status }, { key: 'createdAt', label: 'Date', render: (o: any) => o.createdAt ? day(new Date(o.createdAt).toISOString()) : '—' },
        { key: 'priceUsd', label: 'Prix', right: true, num: true, render: (o: any) => usd(o.priceUsd) }, { key: 'id', label: '', right: true, render: (o: any) => <button className="btn sm" onClick={() => setOpen(o)}>Ouvrir</button> }]} /></>}</div>;
}
