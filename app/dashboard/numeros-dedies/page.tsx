'use client';
import { useEffect, useState } from 'react';
import { Dossier } from '@/components/comms/Dossier';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';
const CC = ['AU', 'AT', 'BE', 'BR', 'CA', 'CH', 'CL', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'HK', 'IE', 'IL', 'IT', 'LT', 'LV', 'MX', 'NL', 'NO', 'NZ', 'PL', 'PR', 'PT', 'SE', 'US', 'ZA'];
const names = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
const TYPE: Record<string, string> = { local: 'Fixe local', mobile: 'Mobile', national: 'National', tollfree: 'Gratuit pour l’appelant', whatsapp: 'WhatsApp' };
const REG: [string, string][] = [['business_name', 'Nom de l’entreprise'], ['business_address', 'Adresse de l’entreprise'], ['suburb', 'Ville ou quartier'], ['postcode', 'Code postal'], ['state', 'État'], ['country', 'Pays'], ['contact_name', 'Personne à contacter'], ['contact_number', 'Téléphone du contact'], ['use_case', 'Usage prévu']];
const ST: Record<string, [string, string]> = { awaiting: ['info', 'Vérification en cours'], pending: ['info', 'Activation'], active: ['ok', 'Actif'], pastdue: ['warn', 'Impayé'], released: ['info', 'Résilié'], failed: ['bad', 'Échec, remboursé'] };
export default function Numeros() {
  const d = useData('/api/comms/overview'), confirm = useConfirm();
  const [country, setCountry] = useState('US'), [type, setType] = useState('local'), [offers, setOffers] = useState<any[] | null>(null), [auto, setAuto] = useState(false);
  const [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [req, setReq] = useState(newId);
  const [countries, setCountries] = useState<string[]>(CC), [contains, setContains] = useState(''), [sub_, setSub] = useState(true);
  const [dossierFor, setDossierFor] = useState<any>(null), [regFor, setRegFor] = useState<any>(null), [reg, setReg] = useState<Record<string, string>>({});
  useEffect(() => { if (d.data?.numbersEnabled) api('/api/comms/numbers?countries=1').then(r => { if (r.countries?.length) setCountries(r.countries); }).catch(() => {}); }, [d.data?.numbersEnabled]);
  const search = async () => { setE(''); setOk(''); setBusy(true); setOffers(null); try { setOffers((await api(`/api/comms/numbers?country=${country}&type=${type}&contains=${encodeURIComponent(contains)}`)).offers); } catch (x) { setE(msg(x)); } setBusy(false); };
  const buy = async (o: any, extra: { dossierId?: string; registration?: Record<string, string> } = {}) => {
    if ((o.needs === 'dossier' || o.needs === 'address') && !extra.dossierId) { setE(''); setOk(''); setDossierFor(o); return; }
    if (o.needs === 'registration' && !extra.registration) { setE(''); setOk(''); setRegFor(o); return; }
    const total = o.setupUnits + o.monthlyUnits;
    if (!(await confirm({ title: 'Acheter ce numéro ?', message: `${o.number} : ${money(total)} maintenant${o.setupUnits ? ` (dont ${money(o.setupUnits)} de mise en service)` : ''}, puis ${money(o.monthlyUnits)} par mois ${auto ? 'prélevés automatiquement' : 'à renouveler par vous'}. Si vos justificatifs sont en cours de vérification, le montant est réservé et remboursé en cas de refus.`, confirmLabel: 'Acheter' }))) return;
    setE(''); setOk(''); setBusy(true);
    try { const r = await api('/api/comms/numbers', { method: 'POST', body: JSON.stringify({ country, type, key: o.key, requestId: req, maxUnits: total, autoRenew: auto, substitute: sub_, ...extra }) }); setOk(r.status === 'active' ? 'Numéro activé.' : r.status === 'awaiting' ? 'Justificatifs envoyés : le numéro sera activé automatiquement après vérification.' : 'Activation en cours.'); setOffers(null); setRegFor(null); setReq(newId()); d.reload(); }
    catch (x: any) { setE(msg(x)); if (x?.status && x.status < 500) setReq(newId()); d.reload(); }
    setBusy(false);
  };
  const act = async (n: any, action: 'autoRenew' | 'renew' | 'release', on?: boolean) => {
    if (action === 'release' && !(await confirm({ title: 'Résilier ce numéro ?', message: `${n.number} ne recevra plus de messages. Cette action est définitive.`, confirmLabel: 'Résilier', danger: true }))) return;
    if (action === 'renew' && !(await confirm({ title: 'Renouveler ?', message: `${money(n.monthlyUnits)} pour un mois de plus.`, confirmLabel: 'Renouveler' }))) return;
    setE(''); try { await api('/api/comms/numbers', { method: 'PATCH', body: JSON.stringify({ id: n.id, action, on }) }); d.reload(); } catch (x) { setE(msg(x)); }
  };
  const mine: any[] = d.data?.numbers ?? [];
  return <div className="stack"><PageHead title="Numéros SMS" sub="Un numéro à vous pour envoyer et recevoir des SMS." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {d.data && !d.data.numbersEnabled && <section className="card"><Empty title="Bientôt disponible" hint="L’achat de numéros n’est pas encore ouvert." /></section>}
    {d.data?.numbersEnabled && <section className="card cb-form" aria-labelledby="n1"><h2 id="n1">Trouver un numéro</h2>
      <div className="cb-grid"><div><label htmlFor="nc">Pays</label><select id="nc" className="in" value={country} onChange={x => { setCountry(x.target.value); setOffers(null); }}>{countries.map(c => <option key={c} value={c}>{names?.of(c) ?? c}</option>)}</select></div>
        <div><label htmlFor="nt">Type</label><select id="nt" className="in" value={type} onChange={x => { setType(x.target.value); setOffers(null); }}><option value="local">{TYPE.local}</option><option value="mobile">{TYPE.mobile}</option><option value="national">{TYPE.national}</option><option value="tollfree">{TYPE.tollfree}</option></select></div>
        <div><label htmlFor="nk">Chiffres souhaités (facultatif)</label><input id="nk" className="in" value={contains} maxLength={16} inputMode="tel" onChange={x => { setContains(x.target.value); setOffers(null); }} /></div></div>
      <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={auto} onChange={x => setAuto(x.target.checked)} /> <span>Renouveler automatiquement chaque mois depuis mon solde.</span></label>
      <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={sub_} onChange={x => setSub(x.target.checked)} /> <span>Si le numéro choisi n’est plus libre après vérification, prendre un numéro équivalent au même prix.</span></label>
      <button className="btn p" disabled={busy} onClick={search}>{busy ? 'Recherche…' : 'Rechercher'}</button>
      {offers && !offers.length && <Empty title="Aucun numéro disponible" hint="Essayez un autre pays ou un autre type." />}
      {offers?.map(o => <div key={o.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <span><b>{o.number}</b><br /><small className="mut">{o.locality ? `${o.locality} · ` : ''}{money(o.monthlyUnits)} par mois{o.setupUnits ? ` · mise en service ${money(o.setupUnits)}` : ''} · envoi{o.inbound ? ' et réception' : ''}{o.mms ? ' · images' : ''}{o.needs ? ' · justificatifs demandés' : ''}</small></span>
        <button className="btn sm" disabled={busy} onClick={() => buy(o)}>Acheter</button></div>)}
    </section>}
    {dossierFor && <Dossier key={dossierFor.key} country={dossierFor.country} type={dossierFor.type} countries={countries} onClose={() => setDossierFor(null)} onReady={id => { const o = dossierFor; setDossierFor(null); buy(o, { dossierId: id }); }} />}
    {regFor && <section className="card cb-form" aria-labelledby="rg"><h2 id="rg">Informations demandées pour {regFor.number}</h2>
      <div className="cb-grid">{REG.map(([k, label]) => <div key={k}><label htmlFor={'rg' + k}>{label}</label><input id={'rg' + k} className="in" value={reg[k] ?? ''} onChange={x => setReg(r => ({ ...r, [k]: x.target.value }))} /></div>)}</div>
      <div style={{ display: 'flex', gap: 8 }}><button className="btn p" disabled={busy || REG.some(([k]) => !(reg[k] ?? '').trim())} onClick={() => buy(regFor, { registration: reg })}>Continuer</button><button className="btn" onClick={() => setRegFor(null)}>Fermer</button></div></section>}
    <section className="card cb-form" aria-labelledby="n2"><h2 id="n2">Mes numéros SMS</h2>
      {!mine.length && <Empty title="Aucun numéro pour le moment" />}
      {mine.map(n => <article key={n.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{n.number}</b><span className={'badge ' + (ST[n.status]?.[0] ?? 'info')}>{ST[n.status]?.[1] ?? n.status}</span></div>
        <small className="mut">{TYPE[n.type] ?? n.type}{n.monthlyUnits ? ` · ${money(n.monthlyUnits)} par mois` : ''}{n.nextAt ? ` · échéance ${new Date(n.nextAt).toLocaleDateString('fr-FR')}` : ''}</small>
        {n.status === 'awaiting' && <div style={{ marginTop: 8 }}><button className="btn sm d" onClick={() => act(n, 'release')}>Annuler</button></div>}
        {!n.adminAssigned && ['active', 'pastdue'].includes(n.status) && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ display: 'flex', gap: 6, margin: 0 }}><input type="checkbox" checked={n.autoRenew} onChange={x => act(n, 'autoRenew', x.target.checked)} /> Renouvellement automatique</label>
          <button className="btn sm" onClick={() => act(n, 'renew')}>Renouveler</button><button className="btn sm d" onClick={() => act(n, 'release')}>Résilier</button></div>}
      </article>)}
    </section></div>;
}
