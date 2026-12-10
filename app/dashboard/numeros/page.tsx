'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Gauge, Info, MessageCircle, Phone, RefreshCw, Undo2, Wallet, X } from 'lucide-react';
import { dialCode, phoneCountries, toForwardingDigits } from '@/lib/numbers/phone';
import { CopyRow } from '@/components/CopyBtn';
import { api, msg, useData } from '@/lib/client';
import { day, Empty, PageHead, Stat } from '@/components/Bits';
import DataTable from '@/components/DataTable';
import { useBulk, oneDayOld } from '@/components/Bulk';
import { Err } from '@/components/Wizard';
import Combo from '@/components/Combo';
import TopupModal from '@/components/TopupModal';
// Numéros WhatsApp / Telegram (vérification par SMS), payés uniquement avec le solde disponible. Le prix est recalculé côté serveur à l'achat.
const usd = (n: number | string | null | undefined) => n == null || n === '' || isNaN(Number(n)) ? '—' : Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const xof = (n: number) => `${n.toLocaleString('fr-FR')} XOF`;
const newRef = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(16).slice(2)}`).replace(/-/g, '').slice(0, 32);
const ST: Record<string, string> = { reserved: 'Achat en cours', review: 'Vérification', waiting: 'En attente du code', received: 'Code reçu', failed: 'Remboursé' };
const BADGE: Record<string, string> = { reserved: 'warn', review: 'warn', waiting: 'warn', received: 'ok', failed: 'info' };
const REASON: Record<string, string> = { user_cancel: 'Annulation acceptée.', timeout: 'Aucun code reçu dans le délai.', number_used: 'Numéro signalé comme déjà utilisé.', canceled: 'Numéro annulé.', banned: 'Numéro refusé.', purchase_not_found: 'L’achat n’a pas abouti.', no_free_phones: 'Aucun numéro libre.' };
const regionFr = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
const PHONE_OPTS = phoneCountries().map(iso => ({ value: iso, label: `${(() => { try { return regionFr?.of(iso) ?? iso; } catch { return iso; } })()} (${dialCode(iso)})` })).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
const defaultIso = () => { const r = typeof navigator !== 'undefined' ? navigator.language.split('-')[1]?.toUpperCase() : ''; return r && PHONE_OPTS.some(o => o.value === r) ? r : 'BJ'; };
const live = (o: any) => o.status === 'reserved' || o.status === 'review' || o.status === 'waiting';
function useGet<T = any>(path: string | null) {
  const [d, setD] = useState<T | null>(null), [e, setE] = useState(''), [l, setL] = useState(false);
  useEffect(() => { if (!path) { setD(null); setE(''); return; } let stop = false; setL(true); setE(''); api(path).then(r => !stop && setD(r)).catch(x => !stop && (setE(msg(x)), setD(null))).finally(() => !stop && setL(false)); return () => { stop = true; }; }, [path]);
  return { d, e, l };
}
/** Pays signalés en rupture (au premier refus « aucun numéro libre »), lus en direct hors cache et rafraîchis chaque minute. */
function useDry() {
  const [dry, setDry] = useState<Record<string, string[]>>({});
  const reload = useCallback(() => { fetch('/api/numbers/dry', { cache: 'no-store' }).then(r => r.json()).then(j => setDry(j?.dry ?? {})).catch(() => {}); }, []);
  useEffect(() => { reload(); const t = setInterval(reload, 60_000); return () => clearInterval(t); }, [reload]);
  return [dry, reload] as const;
}
function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((to - now) / 1000)); return <span>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}
function Order({ first, onChange, onNew }: { first: any; onChange?: () => void; onNew?: (o: any) => void }) {
  const [o, setO] = useState(first), [e, setE] = useState(''), [busy, setBusy] = useState(false); const t = useRef<any>(null);
  useEffect(() => setO(first), [first.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let stop = false; const tick = async () => { try { const r = await api(`/api/numbers/orders/${o.id}`); if (stop) return; setO(r); if (!live(r)) { onChange?.(); return; } } catch { /* on réessaie */ } t.current = setTimeout(tick, 4000); };
    if (live(o)) t.current = setTimeout(tick, 3000); return () => { stop = true; clearTimeout(t.current); };
  }, [o.id, live(o)]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (path: string, body?: unknown, fresh?: boolean) => { setE(''); setBusy(true); try { const r = await api(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }); if (fresh) onNew?.(r); else setO(r); onChange?.(); } catch (x) { setE(msg(x)); } finally { setBusy(false); } };
  return <div className="card stack" style={{ gap: 12 }}>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><b>{o.serviceName} · {o.countryName}</b><span className={'badge ' + (BADGE[o.status] ?? 'info')}>{ST[o.status] ?? o.status}</span><span className="mut" style={{ marginLeft: 'auto' }}>{xof(o.priceXof)} · {usd(o.priceUsd)}</span></div>
    {o.status === 'reserved' && <p className="mut" role="status">Achat en cours… votre numéro apparaît dans quelques instants.</p>}
    {o.status === 'review' && <p className="mut" role="status">Vérification en cours : le résultat de votre achat est en cours de confirmation. Vos fonds sont protégés : ils seront réglés ou remis sur votre solde automatiquement.</p>}
    {o.phone && <CopyRow label="Numéro" value={o.phone} mono />}
    {o.forwardingNumber && <p className="mut" style={{ margin: 0, fontSize: 13.5 }}>Appel renvoyé vers +{o.forwardingNumber.replace(/^\+/, '')}.</p>}
    {o.status === 'waiting' && <>
      <p className="mut" role="status"><Clock size={14} style={{ verticalAlign: -2 }} /> En attente du code… (actualisation automatique) {o.expiresAt ? <>Il reste <b><Countdown to={o.expiresAt} /></b>.</> : null}</p>
      <p className="mut" style={{ margin: 0, fontSize: 13.5 }}>Saisissez ce numéro dans {o.serviceName}, demandez le code par SMS{o.options?.voice ? ' (ou par appel)' : ''}, il apparaîtra ici.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button className="btn" disabled={busy} onClick={() => act(`/api/numbers/orders/${o.id}/cancel`)}><X size={15} /> Annuler et être remboursé</button>
        <button className="btn" disabled={busy} onClick={() => act(`/api/numbers/orders/${o.id}/report`)}><Undo2 size={15} /> Numéro déjà utilisé</button></div></>}
    {o.status === 'received' && <><div className="kv"><div>Code <b style={{ fontSize: 28, letterSpacing: 2 }}>{o.code || '—'}</b></div>{o.smsText ? <div className="mut">{o.smsText}</div> : null}</div>{o.code ? <CopyRow label="Copier le code" value={o.code} mono /> : null}
      {o.canReuse && <div><button className="btn" disabled={busy} onClick={() => act(`/api/numbers/orders/${o.id}/reuse`, { ref: newRef() }, true)}><RefreshCw size={15} /> Racheter ce numéro ({xof(o.priceXof)})</button></div>}</>}
    {o.status === 'failed' && <><p className="okm" role="status">{REASON[o.error ?? ''] ?? 'La commande n’a pas abouti.'} {usd(o.priceUsd)} ont été remis sur votre solde.</p></>}
    <Err m={e} /></div>;
}
function Buy({ avail, onOrder, onTopup, dry, onDry }: { avail: number; onOrder: (o: any) => void; onTopup: () => void; dry: Record<string, string[]>; onDry: () => void }) {
  const cat = useGet<any>('/api/numbers/catalog');
  const [service, setService] = useState('whatsapp'), [country, setCountry] = useState(''), [operator, setOperator] = useState('any'), [reuse, setReuse] = useState(false), [voice, setVoice] = useState(false), [fwd, setFwd] = useState(false), [fIso, setFIso] = useState(defaultIso), [num, setNum] = useState('');
  const [e, setE] = useState(''), [busy, setBusy] = useState(false), [ref, setRef] = useState(newRef), [seen, setSeen] = useState<Record<string, string[]>>({});
  const out = new Set([...(dry[service] ?? []), ...(seen[service] ?? [])]);   // en rupture : signalé par le serveur ou constaté à l'instant
  const list: any[] = (cat.d?.countries?.[service] ?? []).map((x: any) => out.has(x.slug) ? { ...x, available: false, count: 0, operators: [] } : x), price = cat.d?.price, c = list.find(x => x.slug === country);
  const cOpts = useMemo(() => [{ value: 'any', label: 'N’importe quel pays (le moins cher disponible)', hint: 'Le pays est choisi automatiquement' }, ...[...list].sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name, 'fr')).map(x => ({ value: x.slug, label: x.name, hint: x.available ? `${x.count.toLocaleString('fr-FR')} numéros${x.rate != null ? ` · ${Math.round(x.rate)} % de codes reçus` : ''}` : 'Épuisé pour le moment', disabled: !x.available }))], [cat.d, service, dry, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  const oOpts = useMemo(() => [{ value: 'any', label: 'Tous les opérateurs (recommandé)' }, ...(c?.operators ?? []).map((o: any) => ({ value: o.name, label: o.name, hint: `${o.count.toLocaleString('fr-FR')} numéros${o.rate != null ? ` · ${Math.round(o.rate)} % de codes reçus` : ''}` }))], [c]);
  const anyC = country === 'any', digits = fwd ? toForwardingDigits(fIso, num) : null, soldOut = !!c && !c.available;
  const enough = price?.usd != null && avail >= price.usd, fwdOk = !fwd || !!digits, ready = !!country && !soldOut && !!price && fwdOk;
  const flag = (svc: string, slug: string) => { if (!slug || slug === 'any') return; setSeen(m => (m[svc] ?? []).includes(slug) ? m : { ...m, [svc]: [...(m[svc] ?? []), slug] }); onDry(); };
  const buy = async () => { setE(''); setBusy(true); try { const o = await api('/api/numbers/orders', { method: 'POST', body: JSON.stringify({ ref, service, country, ...(operator !== 'any' ? { operator } : {}), ...(reuse ? { reuse: true } : {}), ...(voice ? { voice: true } : {}), ...(fwd && digits ? { forwardingNumber: digits } : {}) }) }); setRef(newRef()); if (o?.status === 'failed' && o?.error === 'no_free_phones') flag(service, country); onOrder(o); } catch (x) { if ((x as any)?.message === 'no_free_phones') flag(service, country); setE(msg(x)); } setBusy(false); };
  return <div className="pxg"><div className="card stack" style={{ gap: 16 }}>
    {cat.d?.notice && <div className="card" role="status" style={{ display: 'flex', gap: 10 }}><Info size={18} style={{ flex: 'none', marginTop: 2 }} /><span>{cat.d.notice}</span></div>}
    <p className="mut" style={{ margin: 0 }}>C’est une <b>vérification</b> : un numéro temporaire qui reçoit le code de vérification demandé. Ce n’est pas un numéro à conserver. Temps d’attente maximal : 15 minutes ; si aucun SMS n’arrive au bout de 5 minutes, la commande peut expirer. Si aucun code n’arrive ou si vous annulez, vous êtes remboursé aussitôt.</p>
    <div className="tabs" role="tablist">{(cat.d?.services ?? [{ key: 'whatsapp', label: 'WhatsApp' }, { key: 'telegram', label: 'Telegram' }]).map((s: any) => <button key={s.key} role="tab" aria-selected={service === s.key} className={service === s.key ? 'on' : ''} onClick={() => { setService(s.key); setCountry(''); setOperator('any'); }}><MessageCircle size={15} style={{ verticalAlign: -2, marginRight: 6 }} />{s.label}</button>)}</div>
    <Combo label="Pays" value={country} options={cOpts} loading={cat.l} placeholder="Choisir un pays…" emptyText="Aucun pays disponible pour le moment" onChange={v => { setCountry(v); setOperator('any'); }} /><Err m={cat.e} />
    {soldOut && <p className="err" role="alert">Aucun numéro libre pour ce pays pour le moment : choisissez-en un autre ou « N’importe quel pays ».</p>}
    {c && !anyC && c.operators.length > 1 && <Combo label="Opérateur" value={operator} options={oOpts} onChange={setOperator} />}
    <div className="stack" style={{ gap: 8 }}>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={reuse} onChange={x => setReuse(x.target.checked)} /><span>Pouvoir racheter ce numéro plus tard <span className="mut">(option de réutilisation)</span></span></label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={voice} onChange={x => setVoice(x.target.checked)} /><span>Autoriser aussi la validation par appel vocal</span></label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={fwd} onChange={x => setFwd(x.target.checked)} /><span>Renvoyer l’appel vers mon téléphone</span></label>
      {fwd && <div className="stack" style={{ gap: 8 }}><Combo label="Pays de votre téléphone" value={fIso} options={PHONE_OPTS} onChange={setFIso} />
        <input className="in" type="tel" inputMode="tel" autoComplete="tel-national" placeholder={`Votre numéro, comme on le compose dans ce pays (indicatif ${dialCode(fIso)} ajouté pour vous)`} value={num} onChange={x => setNum(x.target.value.replace(/[^\d+\s().-]/g, ''))} aria-label="Numéro de renvoi" />
        {digits ? <p className="mut" style={{ margin: 0, fontSize: 13 }}>L’appel sera renvoyé vers <b>+{digits}</b>.</p> : num ? <p className="err" role="alert" style={{ margin: 0 }}>Ce numéro n’a pas la bonne longueur pour ce pays.</p> : null}</div>}</div></div>
    <div className="card pxs stack" style={{ gap: 14 }}><h3 style={{ margin: 0 }}>Récapitulatif</h3>
      <div className="kv"><div>Service <b>{service === 'telegram' ? 'Telegram' : 'WhatsApp'}</b></div><div>Pays <b>{anyC ? 'N’importe quel pays' : c?.name ?? '—'}</b></div>{operator !== 'any' && <div>Opérateur <b>{operator}</b></div>}
        <div className="tot">Total à payer <b>{price ? xof(price.xof) : '—'}</b></div>{price?.usd != null && <div className="mut">soit {usd(price.usd)} au taux du jour</div>}<div className="mut">Solde disponible : {usd(avail)}</div></div>
      {ready && !enough && <p className="err" role="alert">Solde disponible insuffisant pour cet achat. Rechargez votre solde pour continuer.</p>}<Err m={e} />
      {ready && !enough ? <button className="btn p lg full" onClick={onTopup}><Wallet size={16} style={{ verticalAlign: -3, marginRight: 6 }} />Recharger mon solde</button>
        : <button className="btn p lg full" disabled={busy || !ready} onClick={buy}>{busy ? 'Achat en cours…' : 'Obtenir un numéro'}</button>}
      <p className="mut" style={{ margin: 0, fontSize: 13 }}>Débité de votre solde disponible, uniquement à l’achat et seulement si vous avez les fonds. Remboursé aussitôt si le code n’arrive pas.</p></div></div>;
}
export default function Numeros() {
  const me = useData('/api/numbers/me');
  const [tab, setTab] = useState<'buy' | 'history'>('buy'), [page, setPage] = useState(1), [cur, setCur] = useState<any>(null), [open, setOpen] = useState<any>(null), [top, setTop] = useState(false);
  const curRef = useRef<HTMLDivElement>(null), bal = useData('/api/balance'), h = useData(`/api/numbers/orders?page=${page}&size=10`);
  const bulk = useBulk({ c: 'fivesim_orders', mine: true, rows: h.data?.items ?? [], reload: h.reload, label: 'numéro', canDelete: (r: any) => oneDayOld(r) && (r.refunded || r.status === 'failed'), danger: 'Seuls les numéros remboursés de plus d’une journée sont supprimés.' }); const avail = Number(bal.data?.available ?? 0);
  const [dry, reloadDry] = useDry();
  const refresh = useCallback(() => { bal.reload(); h.reload(); me.reload(); reloadDry(); }, [bal.reload, h.reload, me.reload, reloadDry]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (o: any) => { setCur(o); refresh(); setTimeout(() => curRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100); };
  if (h.error === msg({ message: 'numbers_disabled' })) return <div className="stack"><PageHead title="Numéros WhatsApp et Telegram" sub="Numéros temporaires pour recevoir vos codes de vérification." /><Empty title="Service bientôt disponible" hint="Les numéros ne sont pas encore activés sur ce compte." /></div>;
  return <div className="stack"><PageHead title="Numéros WhatsApp et Telegram" sub="Recevez le code de vérification de WhatsApp ou Telegram sur un numéro temporaire, payé avec votre solde disponible." />
    <div className="g4"><Stat icon={Wallet} label="Solde disponible" value={usd(bal.data?.available)} /><Stat icon={Gauge} label="Note du compte" value={me.data ? `${me.data.rating} / ${me.data.max}` : '—'} /></div>
    {me.data?.blockedUntil && <p className="mut" style={{ margin: 0, fontSize: 13.5 }}><b>Achats bloqués jusqu’au {new Date(me.data.blockedUntil).toLocaleString('fr-FR')} (note à zéro), puis la note revient à 96.</b></p>}
    <div><button className="btn btn-ctr" onClick={() => setTop(true)}><Wallet size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Recharger mon solde</button></div>
    {top && <TopupModal onClose={() => setTop(false)} onDone={() => { bal.reload(); }} />}
    <div className="tabs" role="tablist">{([['buy', 'Obtenir un numéro', Phone], ['history', 'Mes numéros', MessageCircle]] as const).map(([k, l, I]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={15} style={{ verticalAlign: -2, marginRight: 6 }} />{l}</button>)}</div>
    {tab === 'buy' && <Buy avail={avail} onOrder={done} onTopup={() => setTop(true)} dry={dry} onDry={reloadDry} />}
    {cur && tab === 'buy' && <div ref={curRef}><Order key={cur.id} first={cur} onChange={refresh} onNew={done} /></div>}
    {tab === 'history' && <>{open && <Order key={open.id} first={open} onChange={refresh} onNew={o => { setOpen(o); refresh(); }} />}
      {bulk.status}<DataTable loading={h.loading} rows={h.data?.items ?? []} empty="Aucun numéro pour le moment" server={{ total: h.data?.total ?? 0, page, size: 10, onPage: setPage }} toolbar={bulk.toolbar} cols={[...bulk.pre, 
        { key: 'service', label: 'Service', render: (o: any) => `${o.serviceName} · ${o.countryName}` }, { key: 'phone', label: 'Numéro', render: (o: any) => o.phone ?? '—' }, { key: 'code', label: 'Code', render: (o: any) => o.code ?? '—' },
        { key: 'status', label: 'Statut', render: (o: any) => ST[o.status] ?? o.status }, { key: 'createdAt', label: 'Date', render: (o: any) => o.createdAt ? day(new Date(o.createdAt).toISOString()) : '—' },
        { key: 'priceUsd', label: 'Prix', right: true, num: true, render: (o: any) => usd(o.priceUsd) }, { key: 'id', label: '', right: true, render: (o: any) => <button className="btn sm" onClick={() => setOpen(o)}>Ouvrir</button> }]} /></>}</div>;
}
