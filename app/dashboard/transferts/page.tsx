'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Send, Download, RefreshCw, Globe, Wallet } from 'lucide-react';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { Copy, Empty, PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
// Transferts d'argent à l'étranger : destination → montant → bénéficiaire → prix → confirmation.
const TYPE: Record<string, string> = { bank: 'Compte bancaire', mobile_money: 'Mobile money', 'cash pickup': 'Retrait en espèces', cash_pickup: 'Retrait en espèces' };
const REASON: Record<string, string> = { family_support: 'Soutien familial', salary: 'Salaire', vendor_payment: 'Paiement d’un fournisseur', education: 'Études', personal: 'Personnel' };
const FIELD: Record<string, string> = { account_name: 'Nom du bénéficiaire', account_number: 'Numéro de compte ou de téléphone', network: 'Réseau', bank_code: 'Banque', bank: 'Banque', bank_name: 'Nom de la banque', iban: 'IBAN', swift_code: 'Code SWIFT', swift: 'Code SWIFT', first_name: 'Prénom', last_name: 'Nom', phone: 'Téléphone', phone_number: 'Téléphone', address: 'Adresse', city: 'Ville', email: 'Adresse e-mail' };
const BADGE: Record<string, [string, string]> = { pending: ['warn', 'En attente'], processing: ['info', 'En cours'], completed: ['ok', 'Livré'], failed: ['bad', 'Échoué, remboursé'] };
const regions = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
const country = (c: string) => { try { return regions?.of(c) ?? c; } catch { return c; } };
const delay = (m: any) => m.etaMinutes ? (m.etaMinutes < 60 ? `Environ ${m.etaMinutes} min` : m.etaMinutes < 1440 ? `Environ ${Math.round(m.etaMinutes / 60)} h` : `Environ ${Math.round(m.etaMinutes / 1440)} jours`) : m.execution === 'automatic' ? 'Envoi automatique' : 'Traitement manuel';
const usd = (v: string | number) => `${Number(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e12)}`);

export default function Transferts() {
  const d = useData('/api/transfers'), confirm = useConfirm();
  const methods: any[] = d.data?.methods ?? [], list: any[] = d.data?.transfers ?? [];
  const [cc, setCc] = useState(''), [mid, setMid] = useState(0), [amount, setAmount] = useState(''), [reason, setReason] = useState('family_support');
  const [ben, setBen] = useState<Record<string, string>>({}), [banks, setBanks] = useState<{ code: string; name: string }[]>([]);
  const [q, setQ] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [req, setReq] = useState(newId);
  const countries = useMemo(() => [...new Set(methods.map(m => m.country as string))].sort((a, b) => country(a).localeCompare(country(b), 'fr')), [methods]);
  const options = methods.filter(m => m.country === cc), m = options.find(x => x.id === mid);
  const needBanks = !!m?.fields.some((f: any) => f.banks);
  useEffect(() => { setBanks([]); if (needBanks) api(`/api/transfers/methods/${mid}/banks`).then(r => setBanks(r.banks ?? [])).catch(x => setE(msg(x))); }, [mid, needBanks]);
  const reset = () => { setQ(null); setE(''); setOk(''); };
  const changed = () => { reset(); setReq(newId()); };   // autre demande : nouvel identifiant
  const amountOk = !!m && /^\d{1,6}([.,]\d{1,2})?$/.test(amount) && Number(amount.replace(',', '.')) * 100 >= m.minMinor && (!m.maxMinor || Number(amount.replace(',', '.')) * 100 <= m.maxMinor);
  const benOk = !!m && m.fields.every((f: any) => !f.required || (ben[f.key] ?? '').trim());
  const price = async () => { reset(); setBusy(true); try { setQ(await api('/api/transfers/quote', { method: 'POST', body: JSON.stringify({ methodId: mid, amount: amount.replace(',', '.') }) })); } catch (x) { setE(msg(x)); } setBusy(false); };
  const send = async () => {
    if (!(await confirm({ title: 'Envoyer le transfert ?', message: `Vous serez débité de ${usd(q.total)}. Le bénéficiaire reçoit environ ${q.receive} ${q.currency}. Vérifiez ses coordonnées : un transfert livré ne peut pas être annulé.`, confirmLabel: 'Envoyer' }))) return;
    setE(''); setBusy(true);
    try {
      await api('/api/transfers', { method: 'POST', body: JSON.stringify({ methodId: mid, amount: amount.replace(',', '.'), reason, beneficiary: ben, requestId: req, expectedTotal: q.total }) });
      setOk('Transfert lancé. Vous serez prévenu dès qu’il est livré.'); setQ(null); setAmount(''); setBen({}); setReq(newId()); d.reload?.();
    } catch (x: any) {
      // Réponse claire du serveur : nouvelle demande. Connexion coupée ou panne : on garde le même identifiant, réessayer ne peut pas envoyer deux fois.
      const clear = x?.status && (x.status < 500 || String(x.message).startsWith('transfer_'));
      if (clear) { setE(msg(x)); setReq(newId()); if (x.message === 'transfer_price_changed') setQ(null); } else setE('La connexion a été interrompue. Vérifiez « Mes transferts » avant de réessayer.');
      d.reload?.();
    }
    setBusy(false);
  };
  if (d.error && !d.data) return <><PageHead title="Transferts d’argent" /><p className="err" role="alert">{d.error}</p></>;
  return <div className="stack"><PageHead title="Transferts d’argent" sub="Envoyez de l’argent à l’étranger depuis votre solde : compte bancaire, mobile money ou retrait en espèces." />
    <div className="mn-stats cb-stats"><Stat icon={Globe} label="Pays disponibles" value={String(countries.length)} /><Stat icon={Send} label="Transferts en cours" value={String(list.filter(t => t.status === 'pending' || t.status === 'processing').length)} /><Stat icon={Wallet} label="Débité de" value="Votre solde" /></div>
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    {d.data && !d.data.enabled && <section className="card"><Empty title="Bientôt disponible" hint="Les transferts d’argent ne sont pas encore ouverts." /></section>}
    {d.data?.enabled && d.data.unavailable && <p className="err" role="alert">Les destinations sont momentanément indisponibles. Réessayez dans un instant.</p>}
    {d.data?.enabled && !d.data.unavailable && <section className="card cb-form" aria-labelledby="t1"><h2 id="t1">Nouveau transfert</h2>
      {!d.data.twoFactor && <p className="err" role="alert">Activez la double authentification pour envoyer de l’argent : <Link href="/dashboard/settings">Paramètres</Link>.</p>}
      <div className="cb-grid">
        <div><label htmlFor="tc">Pays du bénéficiaire</label><select id="tc" className="in" value={cc} onChange={x => { setCc(x.target.value); const o = methods.filter(k => k.country === x.target.value); setMid(o.length === 1 ? o[0].id : 0); setBen({}); changed(); }}><option value="">Choisir un pays</option>{countries.map(c => <option key={c} value={c}>{country(c)}</option>)}</select></div>
        <div><label htmlFor="tm">Mode de réception</label><select id="tm" className="in" disabled={!cc} value={mid || ''} onChange={x => { setMid(Number(x.target.value)); setBen({}); changed(); }}><option value="">Choisir un mode</option>{options.map(o => <option key={o.id} value={o.id}>{TYPE[o.type] ?? o.type} ({o.currency})</option>)}</select></div>
        <div><label htmlFor="ta">Montant à envoyer (USD)</label><input id="ta" className="in" inputMode="decimal" disabled={!m} value={amount} onChange={x => { setAmount(x.target.value); changed(); }} />
          {m && <small className="mut">De {usd(m.minMinor / 100)}{m.maxMinor ? ` à ${usd(m.maxMinor / 100)}` : ''} · {delay(m)}</small>}</div>
        {m && <div><label htmlFor="tr">Motif</label><select id="tr" className="in" value={reason} onChange={x => setReason(x.target.value)}>{(d.data.reasons as string[]).map(r => <option key={r} value={r}>{REASON[r] ?? r}</option>)}</select></div>}
        {m?.fields.map((f: any) => { const id = `b_${f.key}`, label = (FIELD[f.key] ?? f.label) + (f.required ? '' : ' (facultatif)'), set = (x: any) => { setBen({ ...ben, [f.key]: x.target.value }); setOk(''); setReq(newId()); };
          return <div key={f.key}><label htmlFor={id}>{label}</label>
            {f.banks ? <select id={id} className="in" value={ben[f.key] ?? ''} onChange={set}><option value="">{banks.length ? 'Choisir une banque' : 'Chargement…'}</option>{banks.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</select>
              : f.options.length ? <select id={id} className="in" value={ben[f.key] ?? ''} onChange={set}><option value="">Choisir</option>{f.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : <input id={id} className="in" maxLength={200} placeholder={f.placeholder} value={ben[f.key] ?? ''} onChange={set} />}
            {f.hint && <small className="mut">{f.hint}</small>}</div>; })}
      </div>
      {q && <div><div className="kv">Montant envoyé <b>{usd(q.amount)}</b></div><div className="kv">Frais <b>{usd(q.fees)}</b></div><div className="kv big">Total débité <b>{usd(q.total)}</b></div><div className="kv">Le bénéficiaire reçoit environ <b>{q.receive} {q.currency}</b></div>{q.rate && <div className="kv">Taux <b>1 $ = {q.rate} {q.currency}</b></div>}</div>}
      {q ? <button className="btn p" disabled={busy || !benOk || !d.data.twoFactor} onClick={send}>{busy ? 'Envoi…' : 'Envoyer'}</button>
        : <button className="btn p" disabled={busy || !amountOk} onClick={price}>{busy ? 'Calcul…' : 'Voir le prix'}</button>}
    </section>}
    <h2 style={{ margin: '8px 0 0' }}>Mes transferts</h2>
    {d.loading && !d.data ? <div className="mn-grid">{[0, 1].map(i => <div key={i} className="card skel" style={{ height: 150 }} />)}</div> : !list.length ? <div className="card"><Empty title="Aucun transfert" hint="Vos envois apparaîtront ici avec leur état." /></div>
      : <><div><button className="btn" onClick={() => d.reload?.()}><RefreshCw size={16} aria-hidden /> Actualiser</button></div>
        <div className="mn-grid">{list.map(t => { const [cls, label] = BADGE[t.status] ?? ['info', t.status]; return <article key={t.id} className="card mn-card cb-card"><header><span className="mn-type"><Send size={15} aria-hidden /> {country(t.country)} · {TYPE[t.type] ?? t.type}</span><span className={`badge ${cls}`}>{label}</span></header>
          <dl className="cb-dl"><div><dt>Bénéficiaire</dt><dd>{t.to.name || '—'} {t.to.tail}</dd></div><div><dt>Envoyé</dt><dd>{usd(t.amount)}</dd></div><div><dt>Total débité</dt><dd>{usd(t.total)}</dd></div>
            {t.receive && <div><dt>{t.receiveFinal ? 'Reçu' : 'À recevoir'}</dt><dd>{t.receive} {t.currency}</dd></div>}<div><dt>Date</dt><dd>{new Date(t.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
            {t.pickupCode && <div><dt>Code de retrait</dt><dd><b>{t.pickupCode}</b> <Copy text={t.pickupCode} /></dd></div>}</dl>
          {t.status === 'completed' && <button className="btn" onClick={() => downloadFile(`/api/transfers/${t.id}/proof`).catch(x => setE(msg(x)))}><Download size={16} aria-hidden /> Justificatif</button>}</article>; })}</div></>}
  </div>;
}
