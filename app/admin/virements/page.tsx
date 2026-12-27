'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
// Virements reçus sur les comptes bancaires des utilisateurs (à créditer) et contrôle des écarts avec le prestataire.
export default function AdminVirements() {
  const d = useData('/api/admin/virements'), confirm = useConfirm(), x = d.data;
  const [s, setS] = useState({ auto: false, flat: '0', bps: '300' }), [rep, setRep] = useState<any>(null);
  const [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (x) setS({ auto: x.settings.auto, flat: String(x.settings.flat), bps: String(x.settings.bps) }); }, [x]);
  const run = async (f: () => Promise<unknown>, done: string) => { setE(''); setOk(''); setBusy(true); try { await f(); setOk(done); d.reload?.(); } catch (er) { setE(msg(er)); } setBusy(false); };
  const call = (method: string, b: unknown) => api('/api/admin/virements', { method, body: JSON.stringify(b) });
  const act = async (t: any, action: 'credit' | 'ignore') => {
    if (await confirm({ title: action === 'credit' ? 'Créditer ce virement ?' : 'Ignorer ce virement ?', message: action === 'credit' ? `${t.net} $ iront au solde de l’utilisateur, ${t.fee} $ pour vous. À faire seulement si l’argent est dans votre portefeuille.` : 'L’utilisateur ne sera pas crédité.', confirmLabel: action === 'credit' ? 'Créditer' : 'Ignorer', danger: action === 'ignore' }))
      run(() => call('POST', { action, id: t.id }), action === 'credit' ? 'Virement crédité.' : 'Virement ignoré.');
  };
  const block = (title: string, items: any[], line: (i: any) => string) => <div><h3 style={{ margin: '8px 0' }}>{title} : {items.length}</h3>{items.map((i, n) => <p key={n} className="mut" style={{ margin: 0, overflowWrap: 'anywhere' }}>{line(i)}</p>)}</div>;
  return <div className="stack"><PageHead title="Virements et contrôle" sub="Créditez les virements reçus et repérez les écarts avec ScarabPay." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {x && <section className="card cb-form"><h2>Virements à créditer</h2>
      {!x.pending.length ? <p className="mut" style={{ margin: 0 }}>Aucun virement en attente.</p> : x.pending.map((t: any) => <div key={t.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <span><b>{t.amount} $</b> ({t.source}) · commission {t.fee} $ · utilisateur reçoit {t.net} $<br /><small className="mut">{new Date(t.at).toLocaleString('fr-FR')} · {t.merchantId}</small></span>
        <span style={{ display: 'flex', gap: 8 }}><button className="btn p" disabled={busy} onClick={() => act(t, 'credit')}>Créditer</button><button className="btn" disabled={busy} onClick={() => act(t, 'ignore')}>Ignorer</button></span></div>)}
      <button className="btn" disabled={busy} onClick={() => run(() => call('POST', { action: 'poll' }), 'Relevé actualisé.')}>Actualiser</button></section>}
    {x && <section className="card cb-form"><h2>Commission sur les virements reçus</h2>
      <div className="cb-grid"><div><label htmlFor="bf">Part fixe ($)</label><input id="bf" className="in" inputMode="decimal" value={s.flat} onChange={v => setS({ ...s, flat: v.target.value })} /></div>
        <div><label htmlFor="bb">Pourcentage (points de base)</label><input id="bb" className="in" inputMode="numeric" value={s.bps} onChange={v => setS({ ...s, bps: v.target.value })} /><small className="mut">300 = 3 %. Minimum {x.floorBps}.</small></div></div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" checked={s.auto} onChange={v => setS({ ...s, auto: v.target.checked })} /> Créditer automatiquement les nouveaux virements</label>
      <p className="mut" style={{ margin: 0 }}>N’activez le crédit automatique qu’après avoir vérifié que ces virements arrivent bien dans votre portefeuille ScarabPay.</p>
      <button className="btn p" disabled={busy} onClick={() => run(() => call('PUT', { auto: s.auto, flat: Number(s.flat.replace(',', '.')), bps: Number(s.bps) }), 'Réglages enregistrés.')}>Enregistrer</button></section>}
    <section className="card cb-form"><h2>Contrôle avec ScarabPay</h2><p className="mut" style={{ margin: 0 }}>Compare les cartes et les transferts. Rien n’est modifié.</p>
      <button className="btn p" disabled={busy} onClick={() => run(async () => setRep(await api('/api/admin/virements?controle=1')), 'Contrôle terminé.')}>{busy ? 'Patientez…' : 'Contrôler'}</button>
      {rep && <>{rep.errors.map((m: string) => <p key={m} className="err" role="alert">{m}</p>)}
        {block('Cartes fermées dont le remboursement n’a pas été reversé', rep.missed, i => `Carte ${i.id} · ${i.amount} $ avant frais · utilisateur ${i.merchantId}`)}
        {rep.missed.length > 0 && <p className="mut" style={{ margin: 0 }}>Pour les reverser : dans le portail ScarabPay, page Webhooks, renvoyez l’événement card.termination_refunded de la carte (historique de 30 jours).</p>}
        {block('Cartes inconnues du site', rep.unknownCards, i => `${i.id} · ${i.name} · ${i.status} · ${i.balance} $`)}
        {block('Cartes avec un état différent', rep.differentCards, i => `${i.id} · site : ${i.site} · ScarabPay : ${i.provider}`)}
        {block('Transferts inconnus du site', rep.unknownTransfers, i => `${i.reference} · ${i.status} · ${i.total} $`)}</>}</section>
  </div>;
}
