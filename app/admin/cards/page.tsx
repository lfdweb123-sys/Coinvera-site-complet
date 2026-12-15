'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { usd } from '@/components/Bits';
import { CARD_PROPOSED, coverage } from '@/lib/cards/pricing';
const G: { t: string; n?: string; f: [string, string, boolean][] }[] = [
  { t: 'Carte avec vérification d’identité (KYC)', n: 'CryptoInfra facture 5 $ une fois : ce montant est lu en direct et refacturé tel quel. La marge ci-dessous s’y ajoute.', f: [['issueFlat', 'Marge fixe à l’émission (USD)', false], ['issueBps', 'Marge à l’émission, sur le solde d’ouverture (points de base, 100 = 1 %)', true]] },
  { t: 'Carte sans KYC (confidentialité)', n: 'CryptoInfra facture 150 $ par an, renouvelable : la première année est lue en direct, les renouvellements sont prélevés automatiquement chaque année (carte bloquée si impayé).', f: [['privacyIssueFlat', 'Marge fixe à l’émission (USD)', false], ['privacyIssueBps', 'Marge à l’émission, sur le solde d’ouverture (points de base)', true], ['annualFee', 'Renouvellement annuel refacturé (USD, coût 150)', false]] },
  { t: 'Recharge de carte', n: 'Le 1,4 % de CryptoInfra et les frais réseau sont lus en direct. La marge couvre en plus le 1,5 % du portefeuille du programme.', f: [['loadFlat', 'Marge fixe par recharge (USD)', false], ['loadBps', 'Marge par recharge, sur le montant (points de base, 100 = 1 %)', true]] },
  { t: 'Frais récurrents et d’usage refacturés', n: 'Prélevés automatiquement sur le crédit cartes puis le solde (coût CryptoInfra côté portefeuille + petite marge). Les frais prélevés sur la carte elle-même (réseau) sont déjà supportés par son solde.', f: [['monthlyFee', 'Par carte ouverte, tous les 30 jours (USD, coût 1.00)', false], ['paymentFee', 'Par paiement (USD, coût 0.25)', false], ['declineFee', 'Par paiement refusé (USD, coût 0.25)', false], ['threeDsFee', 'Par contrôle 3-D Secure (USD, coût 0.25)', false], ['applePayBps', 'Apple Pay, sur le montant (points de base, coût 35)', true], ['googlePayBps', 'Google / Samsung Pay, sur le montant (points de base, coût 25)', true], ['unblockFee', 'Déblocage d’une carte bloquée (USD, coût 2.00)', false], ['feeGraceDays', 'Jours avant blocage des cartes en cas de frais impayés', true]] }];
const F: [string, string, boolean][] = G.flatMap(g => g.f);
const num = (x: unknown) => Number(String(x ?? '').trim().replace(',', '.'));
export default function C() {
  const { data, error, loading, reload } = useData('/api/admin/cards'); const [v, setV] = useState<any>(null), [m, setM] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (data?.settings) setV(data.settings); }, [data]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setM(''); setOk(false); if (!v) return;
    const vals = F.map(([k, , int]) => ({ k, n: num(v[k]), int })); const bad = vals.find(x => !Number.isFinite(x.n) || x.n < 0 || (x.int && !Number.isInteger(x.n)));
    if (bad) { setM('Valeurs invalides : saisissez des nombres positifs (par exemple 1.50 et 250). Les points de base sont des nombres entiers.'); return; }
    setBusy(true);
    try { await api('/api/admin/cards', { method: 'PUT', body: JSON.stringify({ enabled: !!v.enabled, refundAdvance: v.refundAdvance !== false, ...Object.fromEntries(vals.map(x => [x.k, x.n])) }) }); setOk(true); setM('Enregistré et historisé dans le journal d’audit.'); reload(); }
    catch (x) { setM(msg(x)); }
    setBusy(false);
  };
  return <div className="stack" style={{ maxWidth: 680 }}>
    <h1>Cartes virtuelles</h1>
    {error && !data && <p className="err" role="alert">Impossible de charger les réglages ({error}). <button className="btn" onClick={reload}>Réessayer</button></p>}
    <div className="card stack"><h2 style={{ margin: 0 }}>Portefeuille du programme</h2>
      {data?.error && <p className="err" role="alert">CryptoInfra injoignable ou non configuré ({data.error}). Les réglages ci-dessous restent modifiables.</p>}
      {data?.maintenance && <p className="err">CryptoInfra est en maintenance : émission et recharges suspendues.</p>}
      {data?.wallet?.map((w: any) => <div key={w.core} className="kv"><div><b>{w.name}</b> ({w.status}){w.low ? ' — solde bas' : ''}</div><div>Solde <b>{usd(w.balance)}</b> · dépensé sur 24 h <b>{usd(w.spent24h)}</b>{w.rechargeFeeBps != null ? ` · frais de recharge ${w.rechargeFeeBps / 100} %` : ''}</div>
        {w.addresses.map((a: any) => <div key={a.address}><small>{a.asset_id} :</small> <code style={{ wordBreak: 'break-all' }}>{a.address}</code></div>)}</div>)}
      {data?.liabilities && data?.advances && <div className="kv"><div>Crédit cartes dû aux utilisateurs <b>{usd(data.liabilities.credit)}</b> · fonds réservés (opérations en cours) <b>{usd(data.liabilities.reserved)}</b></div>
        <div>Avances de remboursement en attente de règlement : <b>{data.advances.count}</b> ({usd(data.advances.units)}){data.advances.count ? ` · la plus ancienne : ${data.advances.oldestDays} j` : ''}{data.advances.held ? ` · ${data.advances.held} bloquée(s) (état « held » chez CryptoInfra : à traiter avec leur support)` : ''}{data.advances.stale ? ` · ${data.advances.stale} de plus de 50 jours : à vérifier` : ''}</div>
        {data.oldestPendingMin > 30 && <div className="err">Une opération carte est en attente depuis {data.oldestPendingMin} min : vérifier CryptoInfra et le cron.</div>}</div>}
      {data?.feesDue && data.feesDue.count > 0 && <p className="err" role="status">Frais de carte impayés : {data.feesDue.count} ligne(s), {usd(data.feesDue.units)} chez {data.feesDue.users} utilisateur(s) · la plus ancienne : {data.feesDue.oldestDays} j. Reprise automatique à chaque passage du cron ; blocage des cartes après le délai de grâce.</p>}
      <p className="mut">Chaque carte et chaque recharge est payée par ce portefeuille : alimentez-le en USDT (TRC20 ou BEP20). Utilisateurs avec compte carte : {data?.holders ?? '—'} · opérations en cours : {data?.pendingOrders ?? '—'}.</p></div>
    <form className="card stack" onSubmit={save} aria-busy={loading}>
      <h2 style={{ margin: 0 }}>Activation et marge</h2>
      {!v && <p className="mut" role="status">{loading ? 'Chargement des réglages…' : 'Réglages indisponibles.'}</p>}
      {v && <>
        <label><input type="checkbox" checked={!!v.enabled} onChange={e => setV({ ...v, enabled: e.target.checked })} /> Service de cartes activé pour les utilisateurs</label>
        <label><input type="checkbox" checked={v.refundAdvance !== false} onChange={e => setV({ ...v, refundAdvance: e.target.checked })} /> Créditer le remboursement dès la fermeture de la carte (avance), puis ajuster à l’arrivée du montant réel</label>
        {G.map(g => <fieldset key={g.t} className="stack" style={{ border: '1px solid var(--line, #2a2a2a)', borderRadius: 10, padding: 12, margin: 0 }}><legend><b>{g.t}</b></legend>{g.n && <p className="mut" style={{ margin: 0 }}>{g.n}</p>}
          {g.f.map(([k, l]) => <div key={k}><label htmlFor={k}>{l}</label><input id={k} className="in" inputMode="decimal" value={v[k] ?? ''} onChange={e => setV({ ...v, [k]: e.target.value })} /></div>)}</fieldset>)}
        <p className="mut">La marge s’ajoute au total facturé par CryptoInfra et s’affiche dans le total que paie l’utilisateur ; elle est comptabilisée en revenu de la plateforme. Cliquez sur « Appliquer les tarifs proposés » pour remplir toutes les valeurs conseillées.</p>
        <div><button type="button" className="btn" onClick={() => { setV({ ...v, ...CARD_PROPOSED }); setOk(false); setM('Tarifs proposés appliqués au formulaire : cliquez sur Enregistrer pour les activer.'); }}>Appliquer les tarifs proposés</button></div>
        {(() => { const mk = Object.fromEntries(F.map(([k]) => [k, num(v[k])])) as any; if (!Object.values(mk).every(Number.isFinite)) return null;
          return <div className="kv"><b>Couverture estimée des frais CryptoInfra</b>{[{ load: 50, payments: 10, months: 3 }, { load: 100, payments: 20, months: 3 }, { load: 200, payments: 20, months: 6 }, { load: 100, payments: 30, months: 12, privacy: true }].map(sc => { const c = coverage(mk, sc); return <div key={sc.load + String(sc.privacy)}>{sc.privacy ? 'Carte sans KYC' : 'Carte KYC'} · recharge {sc.load} $ · {sc.payments} paiements · {sc.months} mois : coût {c.cost.toFixed(2)} $ · marge {c.revenue.toFixed(2)} $ · <b className={c.net >= 0 ? 'okm' : 'err'}>{c.net >= 0 ? '+' : ''}{c.net.toFixed(2)} $</b></div>; })}
            <small className="mut">Calcul sur frais réellement refacturés par le moteur de facturation. Non modélisé : frais de refus si plus de 10 % des paiements sont refusés (l’émetteur ne publie pas le montant) et complément réseau si une carte est vide.</small></div>; })()}</>}
      <div><button className="btn p" disabled={!v || busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button> <span className={ok ? 'okm' : 'err'} role="status">{m}</span></div></form></div>;
}
