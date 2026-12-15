'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { CopyRow } from '@/components/CopyBtn';
import { Eye, Plus, Snowflake, Trash2, ShieldCheck, KeyRound, ArrowUpRight, CreditCard } from 'lucide-react';
import { api, auth, msg, useData } from '@/lib/client';
import CardArt, { KIND_LABEL, kindOf } from '@/components/CardArt';
import { byId, networkWarning } from '@/lib/cryptos';
import { PageHead, usd, day, Empty } from '@/components/Bits';
import MomoNote from '@/components/MomoNote';
import DeclineNote from '@/components/DeclineNote';
import { Err, Modal, Nav, Stepper } from '@/components/Wizard';
import FiatPay from '@/components/FiatPay';
import ProCard from '@/components/ProCard';
import { CardsList, CardRow, StdCardDrawer, money } from '@/components/ProCards';
import { useBulk, oneDayOld } from '@/components/Bulk';
const ST: Record<string, string> = { issuing: 'En création', active: 'Active', frozen: 'Gelée', suspended: 'Suspendue', closed: 'Fermée', expired: 'Expirée' };
const OS: Record<string, string> = { reserved: 'En cours', processing: 'En cours', confirmed: 'Terminée', failed: 'Échouée' };
const AMT = /^\d{1,6}(\.\d{1,2})?$/;
function usePoll(url: string | null, done: (d: any) => boolean, every = 5000) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { if (!url) return; let stop = false, t: any; const tick = async () => { try { const r = await api(url); if (stop) return; setD(r); if (done(r)) return; } catch { /* on réessaie */ } t = setTimeout(tick, every); }; tick(); return () => { stop = true; clearTimeout(t); }; }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}
function Wait({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const o = usePoll(`/api/cards/orders/${orderId}`, r => r.status === 'confirmed' || r.status === 'failed');
  useEffect(() => { if (o?.status === 'confirmed') onDone(); }, [o?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (o?.status === 'confirmed') return <p className="okm">Opération terminée. Votre carte est à jour.</p>;
  if (o?.status === 'failed') return <><Err m={msg({ message: o.error })} /><p className="mut">Les fonds ont été remis sur votre solde.</p></>;
  return <p className="mut" role="status">Opération en cours : la carte est créée ou rechargée en quelques minutes. Vous pouvez fermer cette fenêtre, elle apparaîtra dans la liste.</p>;
}
function PayDirect({ spec, onOrder, deposit, onDone, onStage }: { spec: any; onOrder?: (id: string) => void; deposit?: boolean; onDone?: () => void; onStage?: (s: 'choose' | 'pay' | 'done') => void }) {
  const cur = useData('/api/cards/pay-orders'); const [c, setC] = useState(''), [sym, setSym] = useState(''), [po, setPo] = useState<any>(null), [e, setE] = useState(''), [qr, setQr] = useState('');
  const live = usePoll(po ? `/api/cards/pay-orders/${po.id}` : null, r => ['fulfilled', 'failed', 'late_credited', 'closed'].includes(r.status), 8000); const p = live ?? po;
  useEffect(() => { if (p?.status === 'fulfilled' && p.orderId) onOrder?.(p.orderId); if ((p?.status === 'fulfilled' && deposit) || p?.status === 'late_credited') onDone?.(); }, [p?.status, p?.orderId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (po) QRCode.toDataURL(po.address, { margin: 1, width: 180 }).then(setQr).catch(() => {}); }, [po?.address]); // eslint-disable-line react-hooks/exhaustive-deps
  const stage = !po ? 'choose' : (['late_credited', 'failed', 'expired', 'closed'].includes(p.status) || (deposit && p.status === 'fulfilled')) ? 'done' : 'pay';
  useEffect(() => { onStage?.(stage); }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = cur.data?.currencies ?? [];
  const syms: string[] = [...new Set<string>(list.map((x: any) => x.sym))], sel = list.find((x: any) => x.id === c);
  const pickSym = (s: string) => { const nets = list.filter((x: any) => x.sym === s); setSym(s); setC(nets.length === 1 ? nets[0].id : ''); };
  if (!po) return <div className="stack"><label htmlFor="pk">Crypto</label>
    <select id="pk" className="in" value={sym} onChange={x => pickSym(x.target.value)}><option value="">Choisir…</option>{syms.map(x => <option key={x} value={x}>{x}</option>)}</select>
    {sym && <><label htmlFor="pc">Réseau</label><select id="pc" className="in" value={c} onChange={x => setC(x.target.value)}><option value="">Choisir…</option>{list.filter((x: any) => x.sym === sym).map((x: any) => <option key={x.id} value={x.id}>{x.net}</option>)}</select></>}
    {sel && <p className="err" role="alert" style={{ margin: 0 }}>{sel.warning}</p>}
    {!cur.loading && !list.length && <p className="err" role="alert">Paiement direct indisponible : {msg({ message: cur.data?.problem ?? 'no_deposit_address' })}{cur.data?.problem && cur.data.problem !== 'no_deposit_address' ? ` (code : ${cur.data.problem})` : ''}</p>}<Err m={e} />
    <button className="btn p" disabled={!c} onClick={async () => { setE(''); try { setPo(await api(deposit ? '/api/cards/deposits' : '/api/cards/pay-orders', { method: 'POST', body: JSON.stringify({ ...spec, cur: c }) })); } catch (x) { setE(msg(x)); } }}>Afficher l’adresse de paiement</button></div>;
  if (p.status === 'late_credited') return <p className="okm" role="status">Paiement reçu après l’expiration : {usd(p.amountUsd)} ont été crédités sur votre crédit cartes. Vous pouvez recommencer votre commande.</p>;
  if (p.status === 'fulfilled' && deposit) return <p className="okm" role="status">Paiement reçu : {usd(p.amountUsd)} ont été crédités sur votre crédit cartes.</p>;
  if (p.status === 'expired' || p.status === 'closed') return <p className="err" role="status">Cette demande de paiement a expiré. Si vous avez déjà envoyé le montant exact, il sera détecté et crédité automatiquement sur votre crédit cartes (jusqu’à 7 jours) : inutile de renvoyer des fonds.</p>;
  if (p.status === 'failed') return <><Err m={msg({ message: p.error })} /><p className="mut">Votre paiement a été reçu : le montant a été crédité sur votre crédit cartes.</p></>;
  if (p.status === 'paid' || p.status === 'fulfilled') return <p className="mut" role="status">Paiement reçu. {deposit ? 'Crédit en cours…' : 'Création de l’opération en cours…'}</p>;
  const cc = byId(p.cur);
  return <div className="stack"><p className="mut" style={{ margin: 0 }}>Envoyez <b>exactement</b> ce montant, sur le réseau indiqué : le montant exact permet d’identifier votre paiement. Valable 60 minutes.</p>
    <CopyRow label={`Montant exact à envoyer (${cc?.sym ?? 'USDT'})`} value={String(p.amount)} shown={`${p.amount} ${cc?.sym ?? 'USDT'}`} /><CopyRow label="Réseau" value={String(p.net)} /><CopyRow label="Adresse de paiement" value={p.address} mono />
    {cc && <p className="err" role="alert" style={{ margin: 0 }}>{networkWarning(cc)}</p>}
    {qr && <img src={qr} alt="QR code de l’adresse de paiement" width={160} height={160} style={{ justifySelf: 'center' }} />}<p className="mut" role="status" style={{ margin: 0 }}>En attente du paiement… (vérification automatique)</p></div>;
}
function Deposit({ amount: a0, onClose, onDone }: { amount?: number; onClose: () => void; onDone: () => void }) {
  const [a, setA] = useState(String(a0 && a0 >= 5 ? a0 : 20)), [st, setSt] = useState(0), [stage, setStage] = useState<'choose' | 'pay' | 'done'>('choose'), [via, setVia] = useState<'' | 'crypto' | 'momo'>(''), fm = useData('/api/fiat/methods?scope=cards'); const momo = !!fm.data?.enabled; const ok = AMT.test(a) && Number(a) >= 5 && Number(a) <= 10000;
  const cur = st === 0 ? 0 : (via === '' && momo) ? 1 : stage === 'choose' ? 1 : stage === 'pay' ? 2 : 3;
  return <Modal title="Recharger mon crédit cartes" onClose={() => { onClose(); onDone(); }}><Stepper steps={['Montant', 'Réseau', 'Paiement', 'Terminé']} cur={cur} /><div className="sbody"><MomoNote show={momo} />
    {st === 0 ? <>
      <p className="mut" style={{ margin: 0 }}>Le crédit cartes se recharge en crypto (USDT, USDC) ou par mobile money / virement bancaire, et sert uniquement à payer vos cartes (émission et recharges). Il n’est pas retirable. Le montant crédité est exactement celui envoyé.</p>
      <label htmlFor="da">Montant à créditer (USD, de 5 à 10 000)</label><input id="da" className="in" inputMode="decimal" autoFocus value={a} onChange={x => setA(x.target.value)} onKeyDown={x => x.key === 'Enter' && ok && setSt(1)} />
      {!ok && a !== '' && <p className="err" role="alert">Saisissez un montant entre 5 et 10 000 USD (deux décimales au plus).</p>}</> : <>
      {stage !== 'done' && <div className="kv"><div>Montant à créditer <b>{usd(a)}</b></div></div>}
      {via === '' && momo && stage === 'choose' ? <div className="stack"><p className="mut" style={{ margin: 0 }}>Comment voulez-vous payer ?</p><button type="button" className="btn p" onClick={() => setVia('crypto')}>Crypto (USDT / USDC)</button><button type="button" className="btn" onClick={() => setVia('momo')}>Mobile money / virement bancaire</button></div>
        : via === 'momo' ? <FiatPay scope="cards" amount={a} onDone={onDone} onStage={setStage} /> : <PayDirect spec={{ amount: Number(a).toFixed(2) }} deposit onDone={onDone} onStage={setStage} />}</>}
  </div>{st === 0 ? <Nav onNext={() => setSt(1)} disabled={!ok} /> : stage === 'choose' ? <Nav onBack={() => via && momo ? setVia('') : setSt(0)} /> : null}</Modal>;
}
function KycGate({ onOk }: { onOk: () => void }) {
  const [e, setE] = useState(''), [b, setB] = useState(false);
  return <div className="stack"><p><ShieldCheck size={16} /> Cette carte demande une vérification d’identité (une seule fois), assurée par notre prestataire.</p><Err m={e} />
    <button className="btn p" disabled={b} onClick={async () => { setE(''); setB(true); try { const r = await api('/api/cards/kyc', { method: 'POST' }); if (r.status === 'approved') onOk(); else if (r.url) window.open(r.url, '_blank', 'noopener'); } catch (x) { setE(msg(x)); } setB(false); }}>Vérifier mon identité</button>
    <button className="btn" onClick={async () => { setE(''); try { const r = await api('/api/cards/kyc'); if (r.status === 'approved') onOk(); else setE(r.status === 'pending' || r.status === 'review' ? 'Vérification en cours d’examen, réessayez dans quelques instants.' : 'Identité non encore validée.'); } catch (x) { setE(msg(x)); } }}>J’ai terminé la vérification</button></div>;
}
function Checkout({ kind, product, card, kyc, minAmount, onClose, onDone, onDeposit, fees: pr_fees }: any) {
  const [amount, setAmount] = useState(String(minAmount ?? 5)), [name, setName] = useState(''), [q, setQ] = useState<any>(null), [e, setE] = useState(''), [mode, setMode] = useState<'' | 'direct'>(''), [orderId, setOrderId] = useState(''), [busy, setBusy] = useState(false), [kycOk, setKycOk] = useState(false), [st, setSt] = useState(0), [stage, setStage] = useState<'choose' | 'pay' | 'done'>('choose');
  const [kycStart] = useState(() => kind === 'issue' && !!product.requiresKyc && kyc !== 'approved');
  const spec = { kind, ...(kind === 'issue' ? { productCode: product.code, ...(name.trim().length >= 2 ? { nameOnCard: name.trim() } : {}) } : { cardId: card.id }), amount };
  const needKyc = kycStart && !kycOk;
  useEffect(() => { setQ(null); setE(''); if (needKyc || !AMT.test(amount) || orderId) return; const t = setTimeout(async () => { try { setQ(await api('/api/cards/quote', { method: 'POST', body: JSON.stringify(spec) })); } catch (x) { setE(msg(x)); } }, 450); return () => clearTimeout(t); }, [amount, needKyc]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = kind === 'issue' ? 'Nouvelle carte virtuelle' : `Recharger la carte •••• ${card.last4 ?? ''}`;
  const keys = [...(kycStart ? ['kyc'] : []), 'amount', ...(kind === 'issue' ? ['name'] : []), 'recap', 'pay', 'done'], labels: Record<string, string> = { kyc: 'Identité', amount: 'Montant', name: 'Carte', recap: 'Récapitulatif', pay: 'Paiement', done: 'Confirmation' };
  const key = orderId ? 'done' : keys[st], back = () => setSt(n => n - 1), next = () => setSt(n => n + 1);
  const okAmount = AMT.test(amount) && Number(amount) > 0 && (kind !== 'issue' || Number(amount) >= Number(product.minOpening ?? 0));
  return <Modal title={title} onClose={() => { onClose(); if (orderId) onDone(); }}><Stepper steps={keys.map(k => labels[k])} cur={keys.indexOf(key)} /><div className="sbody">
    {key === 'kyc' && <KycGate onOk={() => { setKycOk(true); setSt(1); }} />}
    {key === 'amount' && <><label htmlFor="am">{kind === 'issue' ? 'Solde d’ouverture' : 'Montant à charger'} (USD){kind === 'issue' && <> — minimum {usd(product.minOpening)}</>}</label>
      <input id="am" className="in" inputMode="decimal" autoFocus value={amount} onChange={x => setAmount(x.target.value)} onKeyDown={x => x.key === 'Enter' && okAmount && next()} />
      {!okAmount && amount !== '' && <p className="err" role="alert">{kind === 'issue' ? `Saisissez un montant d’au moins ${usd(product.minOpening)} (deux décimales au plus).` : 'Saisissez un montant valide (deux décimales au plus).'}</p>}</>}
    {key === 'name' && <><label htmlFor="nm">Nom sur la carte (facultatif)</label><input id="nm" className="in" maxLength={26} autoFocus value={name} onChange={x => setName(x.target.value)} onKeyDown={x => x.key === 'Enter' && next()} placeholder="JEAN DUPONT" /><p className="mut" style={{ margin: 0 }}>Laissez vide pour utiliser le nom par défaut.</p></>}
    {key === 'recap' && (q ? <div className="kv">{kind === 'issue' && <div>Carte <b>{product.title ?? 'Carte virtuelle'}</b> · <b>{product.requiresKyc ? 'avec KYC' : 'sans KYC'}</b></div>}{kind === 'issue' && !product.requiresKyc && <div className="mut">Renouvellement chaque année : {usd(product.annualFee)} (prélevé automatiquement).</div>}{kind === 'issue' && <div className="mut">Ensuite : {usd(pr_fees?.monthly ?? 0)} par mois tant que la carte est ouverte.</div>}{kind === 'issue' && name.trim().length >= 2 && <div>Nom sur la carte <b>{name.trim().toUpperCase()}</b></div>}<div>Montant sur la carte <b>{usd(q.amount)}</b></div><div>Frais (service et réseau){q.dynamic === false ? ' — estimation' : ''} <b>{usd(q.fees)}</b></div><div className="tot">Total à payer <b>{usd(q.total)}</b></div><div className="mut">Crédit cartes : {usd(q.credit)} · solde Coinvera : {usd(q.balance)}</div></div> : e ? <Err m={e} /> : <p className="mut" role="status">Calcul des frais en cours…</p>)}
    {key === 'pay' && (!q ? <p className="mut" role="status">Calcul des frais en cours…</p> : <>
      {mode === '' && <div className="kv"><div className="tot">Total à payer <b>{usd(q.total)}</b></div></div>}<Err m={e} />
      {q.covers && mode === '' ? <div className="btns"><button className="btn p" disabled={busy} onClick={async () => { setBusy(true); setE(''); try { setOrderId((await api('/api/cards/orders', { method: 'POST', body: JSON.stringify(spec) })).id); } catch (x) { setE(msg(x)); } setBusy(false); }}>Payer {usd(q.total)} avec mon solde</button>
        <button className="btn" onClick={() => setMode('direct')}>Ou payer directement en USDT</button></div> :
        <>{!q.covers && mode === '' && <><p role="status" style={{ margin: 0 }}>Solde insuffisant : il vous manque <b>{usd(q.missing)}</b>. Rechargez votre crédit cartes en USDT, ou payez directement cette commande en USDT.</p>
          <div className="btns"><button className="btn p" onClick={() => onDeposit?.(Math.max(5, Math.ceil(Number(q.missing))))}>Recharger mon crédit cartes</button><button className="btn" onClick={() => setMode('direct')}>Payer cette commande en USDT</button></div></>}
          {mode === 'direct' && <PayDirect spec={spec} onOrder={setOrderId} onStage={setStage} />}</>}</>)}
    {key === 'done' && <Wait orderId={orderId} onDone={onDone} />}
  </div>
  {key === 'amount' && <Nav onBack={st > 0 ? back : undefined} onNext={next} disabled={!okAmount} />}
  {key === 'name' && <Nav onBack={back} onNext={next} next={name.trim() ? 'Continuer' : 'Passer'} />}
  {key === 'recap' && <Nav onBack={back} onNext={next} next="Continuer vers le paiement" disabled={!q} />}
  {key === 'pay' && (mode === '' ? <Nav onBack={back} /> : stage === 'choose' ? <Nav onBack={() => setMode('')} /> : null)}</Modal>;
}
const COUNTRIES = 'BJ,BF,CI,CM,CD,CG,GA,GH,GN,ML,MA,NE,NG,SN,TG,TN,DZ,EG,KE,TZ,UG,RW,ZA,MG,MR,TD,CF,BI,DJ,KM,MU,FR,BE,CH,LU,CA,US,GB,DE,ES,IT,PT,NL'.split(',');
const NAMES = new Intl.DisplayNames(['fr'], { type: 'region' });
function Onboard({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ firstName: '', lastName: '', dateOfBirth: '', phone: '', country: 'BJ', address: '', city: '', zipCode: '', state: '', email: '' }), [e, setE] = useState(''), [b, setB] = useState(false);
  const set = (k: string) => (x: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(p => ({ ...p, [k]: x.target.value }));
  useEffect(() => { const m = auth.currentUser?.email; if (m) setF(p => p.email ? p : { ...p, email: m }); }, []);
  const ok = ['firstName', 'lastName', 'email', 'dateOfBirth', 'phone', 'country', 'address', 'city', 'state', 'zipCode'].every(k => f[k].trim());
  const L = (id: string, label: string, ac: string, extra: any = {}) => <div key={id}><label htmlFor={'ob_' + id}>{label}</label><input id={'ob_' + id} className="in" autoComplete={ac} value={f[id]} onChange={set(id)} {...extra} /></div>;
  return <form className="card stack" style={{ maxWidth: 560 }} onSubmit={async ev => { ev.preventDefault(); setE(''); setB(true); try { await api('/api/cards/holder', { method: 'POST', body: JSON.stringify({ ...f, phone: f.phone.replace(/[\s.-]/g, ''), state: f.state.trim() }) }); onDone(); } catch (x) { setE(msg(x)); } setB(false); }}>
    <h2 style={{ margin: 0 }}>Créer mon compte carte</h2>
    <p className="mut">L’émetteur de la carte exige votre identité complète, telle qu’elle figure sur votre pièce d’identité. Ces informations lui sont transmises directement et ne sont pas conservées par Coinvera.</p>
    {L('firstName', 'Prénom', 'given-name')}{L('lastName', 'Nom', 'family-name')}{L('email', 'Adresse e-mail du compte carte', 'email', { type: 'email', inputMode: 'email' })}{L('dateOfBirth', 'Date de naissance', 'bday', { type: 'date', max: new Date().toISOString().slice(0, 10) })}
    {L('phone', 'Téléphone avec indicatif international (ex. +22997000000)', 'tel', { type: 'tel', inputMode: 'tel', placeholder: '+22997000000' })}
    <div><label htmlFor="ob_country">Pays de résidence</label><select id="ob_country" className="in" autoComplete="country" value={f.country} onChange={set('country')}>{COUNTRIES.map(c => <option key={c} value={c}>{NAMES.of(c) ?? c}</option>)}</select></div>
    {L('address', 'Adresse', 'street-address')}{L('city', 'Ville', 'address-level2')}{L('state', 'Région / État / Département', 'address-level1')}{L('zipCode', 'Code postal', 'postal-code')}
    <Err m={e} /><button className="btn p" disabled={b || !ok}>{b ? 'Création…' : 'Continuer'}</button></form>;
}
export default function Cards() {
  const d = useData('/api/cards'), pr = useData('/api/cards/products'); const [m, setM] = useState<any>(null); const reload = d.reload;
  const bulk = useBulk({ c: 'card_orders', mine: true, rows: d.data?.orders ?? [], reload, label: 'opération', canDelete: (r: any) => oneDayOld(r) && r.status === 'failed', danger: 'Seules les opérations échouées (fonds remboursés) de plus d’une journée sont supprimées ; une opération en cours ou terminée est conservée.' });
  const timer = useRef<any>(null); useEffect(() => { timer.current = setInterval(() => { if (!document.hidden) reload(); }, 30000); return () => clearInterval(timer.current); }, [reload]);
  const h = d.data?.holder; const products = pr.data?.products ?? []; const prod = (code: string) => products.find((p: any) => p.code === code);
  const close = useCallback(() => setM(null), []);
  const noFunds = !!d.data && !(Number(d.data.credit ?? 0) + Number(d.data.balance ?? 0) > 0);   // sans crédit ni solde : création et recharge grisées
  // Lien depuis « Mes cartes » : ?topup=<carte> ouvre la recharge de cette carte (une seule fois).
  const deep = useRef(false); useEffect(() => { if (deep.current || !d.data || !pr.data) return; deep.current = true; const t = new URLSearchParams(window.location.search).get('topup'); if (!t) return; const c = d.data.cards?.find((k: any) => k.id === t && k.status === 'active'); if (c) setM({ t: 'topup', c }); window.history.replaceState(null, '', window.location.pathname); }, [d.data, pr.data]);
  if (d.error && !d.data) return <><PageHead title="Cartes virtuelles" /><p className="err" role="alert">{d.error}</p></>;
  return <>
    <PageHead title="Cartes virtuelles" sub="Payez en ligne avec une carte rechargée depuis votre solde ou en USDT." />
    <DeclineNote />
    {d.data?.maintenance && <p className="err" role="status">Création et recharge de cartes en maintenance. Vos cartes existantes restent utilisables.</p>}
    {d.data && !h?.registered && <Onboard onDone={reload} />}
    {h?.registered && <>
      {d.data?.feesDue?.count > 0 && <p className="err" role="status">Frais de carte impayés : {usd(d.data.feesDue.amount)}. Rechargez votre solde ou votre crédit cartes : ils sont prélevés automatiquement. Sans règlement sous {pr.data?.fees?.graceDays ?? 7} jours, vos cartes sont bloquées puis débloquées dès que tout est payé.</p>}
      <section className="cp-sum" aria-label="Solde pour payer vos cartes"><div><span className="cp-lbl">Solde disponible pour payer vos cartes</span><b className="cp-amt">{money(Number(d.data?.credit ?? 0) + Number(d.data?.balance ?? 0))}</b>
        <div className="cp-split"><span>Crédit cartes <b>{money(d.data?.credit ?? 0)}</b></span><span>Solde Coinvera <b>{money(d.data?.balance ?? 0)}</b></span></div></div>
        <div className="cp-btns"><button className="btn w" onClick={() => setM({ t: 'deposit' })}><ArrowUpRight size={16} aria-hidden /> Recharger mon crédit</button><button className="btn cp-o" onClick={() => setM({ t: 'issue' })} disabled={d.data?.maintenance || !products.length || noFunds} title={noFunds ? 'Rechargez votre crédit cartes avant de créer une carte' : undefined}><Plus size={16} aria-hidden /> Nouvelle carte</button></div>
        <p className="cp-note" role={noFunds ? 'status' : undefined} style={noFunds ? { color: '#FCD34D' } : undefined}>{noFunds ? 'Rechargez votre crédit cartes ou ajoutez du solde avant de créer ou recharger une carte : ces boutons sont désactivés tant que vous n’avez aucun solde.' : 'Les frais d’émission et de recharge sont affichés avant chaque paiement. Le crédit cartes est dépensé en premier.'}</p>
        {pr.data?.fees && <details className="cp-note"><summary>Frais de fonctionnement des cartes</summary><ul style={{ margin: '8px 0 0', paddingLeft: 18 }}><li>Carte avec KYC : frais d’émission affichés avant paiement, puis {usd(pr.data.fees.monthly)} par mois et par carte ouverte (jusqu’à sa fermeture).</li><li>Carte sans KYC : frais d’émission affichés avant paiement (première année incluse), renouvellement annuel de {usd(pr.data.fees.annualNoKyc)}, puis {usd(pr.data.fees.monthly)} par mois et par carte ouverte.</li><li>Chaque paiement : {usd(pr.data.fees.payment)} ; paiement refusé : {usd(pr.data.fees.decline)} ; contrôle 3-D Secure : {usd(pr.data.fees.threeds)} ; Apple Pay {pr.data.fees.applePayBps / 100} % ; Google / Samsung Pay {pr.data.fees.googlePayBps / 100} %.</li><li>Trois paiements refusés en 24 h bloquent la carte ; son déblocage coûte {usd(pr.data.fees.unblock)}.</li><li>Ces frais sont prélevés automatiquement sur le crédit cartes puis sur le solde. Impayés : cartes bloquées après {pr.data.fees.graceDays} jours, débloquées dès le règlement.</li></ul></details>}</section>
      <div className="cp-h"><h2>Mes cartes</h2></div>
      {d.data.cards.length ? <CardsList cards={d.data.cards.map((c: any) => ({ ...c, status: ({ issuing: 'pending', closed: 'terminated', suspended: 'frozen' } as Record<string, string>)[c.status] ?? c.status, productName: prod(c.productCode)?.title ?? 'Carte virtuelle', terminating: !!c.closing }))} onOpen={(c: any) => setM({ t: 'card', c })} />
        : <Empty title="Aucune carte pour le moment" hint="Créez votre première carte virtuelle en quelques minutes."><button className="btn p" onClick={() => setM({ t: 'issue' })} disabled={d.data?.maintenance || !products.length || noFunds}><Plus size={16} aria-hidden /> Nouvelle carte</button></Empty>}
      <div className="cp-h"><h2>Opérations récentes</h2>{bulk.delAllIds.length > 0 && <button type="button" className="btn sm d" disabled={bulk.busy} onClick={bulk.delAll}><Trash2 size={14} aria-hidden /> Supprimer les remboursées</button>}</div>{bulk.status}
      {d.data.orders.length ? <div className="card cp-ops">{d.data.orders.map((o: any) => { const oc = o.cardId != null ? d.data.cards.find((k: any) => String(k.id) === String(o.cardId)) : null; const lbl = o.kind === 'issue' ? 'Nouvelle carte' : 'Recharge';
        return <div key={o.id} className={'cp-op' + (oc ? ' cp-op-go' : '')} {...(oc ? { role: 'button', tabIndex: 0, 'aria-label': `${lbl} : ouvrir la carte se terminant par ${oc.last4 ?? ''}`, onClick: () => setM({ t: 'card', c: oc }), onKeyDown: (e: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setM({ t: 'card', c: oc }); } } } : {})}>
          <span className={'cp-mini' + (oc ? '' : ' cp-mini-off')} aria-hidden><CardArt name={oc ? (prod(oc.productCode)?.title ?? 'Carte virtuelle') : 'Carte virtuelle'} /></span>
          <span><b>{lbl}</b><br /><small>{o.createdAt ? day(new Date(o.createdAt).toISOString()) : ''}{o.status === 'failed' ? ' · remboursée' : ''}</small></span>
          <span className="cp-oa"><b>{money(o.total)}</b><span className={'pcs ' + (o.status === 'confirmed' ? 'ok' : o.status === 'failed' ? 'bad' : 'warn')}>{OS[o.status] ?? o.status}</span>{bulk.all.includes(o.id) && <button type="button" className="btn sm d" aria-label="Supprimer cette opération" disabled={bulk.busy} onClick={e => { e.stopPropagation(); bulk.delOne(o.id); }}><Trash2 size={14} aria-hidden /></button>}</span></div>; })}</div> : <div className="card"><p className="mut" style={{ margin: 0 }}>Aucune opération pour le moment.</p></div>}</>}
    {m?.t === 'issue' && <IssuePicker fees={pr.data?.fees} products={products} kyc={h?.kycStatus} onClose={close} onDone={() => { reload(); }} onDeposit={(a: number) => setM({ t: 'deposit', amount: a })} />}
    {m?.t === 'topup' && <Checkout kind="topup" card={m.c} minAmount={prod(m.c.productCode)?.rechargeMin ?? 5} onClose={close} onDone={reload} onDeposit={(a: number) => setM({ t: 'deposit', amount: a })} />}
    {m?.t === 'deposit' && <Deposit amount={m.amount} onClose={close} onDone={reload} />}
    {m?.t === 'card' && (() => { const fc = d.data?.cards.find((k: any) => k.id === m.c.id) ?? m.c; return <StdCardDrawer c={{ ...fc, productName: prod(fc.productCode)?.title ?? 'Carte virtuelle', requiresKyc: prod(fc.productCode)?.requiresKyc, fees: pr.data?.fees }} canTopup={!noFunds} onTopup={() => setM({ t: 'topup', c: fc })} onClose={close} onChange={reload} />; })()}
  </>;
}
function IssuePicker({ products, fees, kyc, onClose, onDone, onDeposit }: any) {
  const [p, setP] = useState<any>(products.length === 1 ? products[0] : null);
  if (p) return <Checkout kind="issue" fees={fees} product={p} kyc={kyc} minAmount={p.minOpening} onClose={onClose} onDone={onDone} onDeposit={onDeposit} />;
  return <Modal title="Choisir une carte" onClose={onClose}><div className="stack">{products.map((x: any) => <button key={x.code} type="button" className="card pick" onClick={() => setP(x)}><CardArt name={x.title ?? ''} /><span><span className="pk-t"><b style={{ fontSize: 17 }}>{x.title}</b> {x.brand ?? ''}<span className="badge info">{KIND_LABEL[kindOf(x.title ?? '')]}</span><span className="badge">{x.requiresKyc ? 'Avec KYC' : 'Sans KYC'}</span></span><span className="mut">Dès {usd(x.issueTotalAtMin)} (frais inclus){x.requiresKyc ? ' · vérification d’identité requise (une seule fois)' : ` · aucune vérification d’identité · renouvellement annuel de ${usd(x.annualFee)}`}</span><br /><span className="pk-go">Choisir cette carte →</span></span></button>)}</div></Modal>;
}
