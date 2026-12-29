'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';
const UNIT: Record<string, string> = { month: 'mois', year: 'an' };
const per = (o: any) => `${o.period > 1 ? o.period + ' ' : ''}${UNIT[o.periodUnit] ?? o.periodUnit}${o.period > 1 && o.periodUnit === 'year' ? 's' : ''}`;
const ST: Record<string, [string, string]> = { pending: ['warn', 'En préparation'], setup: ['info', 'À activer'], active: ['ok', 'Active'] };
export default function EmailsPro() {
  const d = useData('/api/hosting/mail'), confirm = useConfirm();
  const [item, setItem] = useState(''), [domain, setDomain] = useState(''), [auto, setAuto] = useState(false), [txt, setTxt] = useState(''), [req, setReq] = useState(newId), [open, setOpen] = useState('');
  const [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const offer = d.data?.offers.find((o: any) => o.itemId === item) ?? d.data?.offers[0];
  const buy = async () => {
    if (!(await confirm({ title: 'Prendre cette offre ?', message: `${offer.label} pour ${domain} : ${money(offer.priceUnits)} débités maintenant, puis ${money(offer.renewUnits)} par ${per(offer)} (prix actuel).`, confirmLabel: 'Acheter' }))) return;
    setE(''); setOk(''); setTxt(''); setBusy(true);
    try { const r = await api('/api/hosting/mail', { method: 'POST', body: JSON.stringify({ itemId: offer.itemId, domain: domain.trim().toLowerCase(), requestId: req, maxUnits: offer.priceUnits, autoRenew: auto }) });
      if (r.status === 'failed') setE('L’achat a échoué : le montant a été remis sur votre solde.'); else setOk(r.status === 'done' ? 'Offre achetée.' : 'Commande en vérification : vous serez prévenu.'); setReq(newId()); d.reload(); }
    catch (x: any) { setE(msg(x)); if (x?.message === 'domain_not_verified') try { setTxt((await api('/api/hosting/mail?verify=' + encodeURIComponent(domain.trim()))).txt); } catch { /* message déjà affiché */ } }
    setBusy(false);
  };
  const act = async (body: any) => { setE(''); setOk(''); try { await api('/api/hosting/mail', { method: 'PATCH', body: JSON.stringify(body) }); d.reload(); } catch (x) { setE(msg(x)); } };
  return <div className="stack"><PageHead title="E-mail professionnel" sub="Des adresses à votre nom de domaine." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {d.data && !d.data.enabled && <section className="card"><Empty title="Bientôt disponible" hint="Ce service n’est pas encore ouvert." /></section>}
    {d.data?.enabled && offer && <section className="card cb-form" aria-labelledby="m1"><h2 id="m1">Choisir une offre</h2>
      <div><label htmlFor="of">Offre</label><select id="of" className="in" value={offer.itemId} onChange={x => setItem(x.target.value)}>{d.data.offers.map((o: any) => <option key={o.itemId} value={o.itemId}>{o.label} : {money(o.priceUnits)} / {per(o)}</option>)}</select></div>
      <div><label htmlFor="dm">Domaine</label><input id="dm" className="in" list="mydomains" placeholder="monentreprise.com" value={domain} onChange={x => { setDomain(x.target.value); setTxt(''); }} />
        <datalist id="mydomains">{d.data.domains.map((x: string) => <option key={x} value={x} />)}</datalist><small className="mut">Pas encore de domaine ? <Link href="/dashboard/domaines">En acheter un</Link></small></div>
      {txt && <p style={{ overflowWrap: 'anywhere' }}>Ajoutez cet enregistrement TXT à la racine de {domain}, patientez, puis recommencez : <code>{txt}</code></p>}
      <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={auto} onChange={x => setAuto(x.target.checked)} /> <span>J’accepte le renouvellement automatique depuis mon solde.</span></label>
      <button className="btn p" disabled={busy || !domain.trim()} onClick={buy}>{busy ? 'Patientez…' : 'Acheter'}</button>
    </section>}
    <section className="card cb-form" aria-labelledby="m2"><h2 id="m2">Mes offres</h2>
      {!d.data?.plans.length && <Empty title="Aucune offre pour le moment" />}
      {d.data?.plans.map((p: any) => <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b style={{ overflowWrap: 'anywhere' }}>{p.domain}</b><span className={'badge ' + (ST[p.status]?.[0] ?? 'info')}>{ST[p.status]?.[1] ?? p.status}</span></div>
        <small className="mut">{p.label}{p.expiresAt ? ` · échéance ${new Date(p.expiresAt).toLocaleDateString('fr-FR')}` : ''}</small>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
          {p.status === 'setup' && <button className="btn sm" onClick={() => act({ plan: p.id, action: 'activate' })}>Activer</button>}
          {p.status === 'active' && <><button className="btn sm" onClick={() => setOpen(open === p.id ? '' : p.id)}>{open === p.id ? 'Fermer' : 'Mes adresses'}</button>
            <button className="btn sm" onClick={async () => { if (await confirm({ title: 'Renouveler ?', message: 'Le prix en vigueur est débité de votre solde.', confirmLabel: 'Renouveler' })) act({ plan: p.id, action: 'renew' }); }}>Renouveler</button>
            <label style={{ display: 'flex', gap: 6, margin: 0 }}><input type="checkbox" checked={p.autoRenew} onChange={x => act({ plan: p.id, action: 'autoRenew', on: x.target.checked })} /> Automatique</label></>}
        </div>
        {open === p.id && <Boxes plan={p.id} domain={p.domain} />}
      </div>)}
    </section></div>;
}
function Boxes({ plan, domain }: { plan: string; domain: string }) {
  const d = useData('/api/hosting/mail?plan=' + plan), confirm = useConfirm();
  const [n, setN] = useState({ localPart: '', password: '' }), [sel, setSel] = useState(''), [f, setF] = useState({ password: '', alias: '', destination: '', keepCopy: true }), [e, setE] = useState(''), [ok, setOk] = useState('');
  const run = async (body: any, done: string) => { setE(''); setOk(''); try { await api('/api/hosting/mail', { method: 'PATCH', body: JSON.stringify({ plan, ...body }) }); setOk(done); d.reload(); return true; } catch (x) { setE(msg(x)); return false; } };
  const x = d.data; if (!x) return <p className="mut">{d.error || 'Chargement…'}</p>;
  const mb = (v: number | null) => (v == null ? '' : `${Math.round(v / 1024 / 1024)} Mo`);
  return <div className="cb-form" style={{ marginTop: 10 }}>
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    {x.mailboxes.map((b: any) => <div key={b.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <b style={{ overflowWrap: 'anywhere' }}>{b.address}</b><br /><small className="mut">{b.used != null ? `${mb(b.used)} utilisés${b.quota ? ` sur ${mb(b.quota)}` : ''}` : ''}</small>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        <Link className="btn sm p" href={`/dashboard/webmail?plan=${plan}&box=${b.id}`}>Ouvrir</Link>
        <button className="btn sm" onClick={() => setSel(sel === b.id ? '' : b.id)}>Réglages</button></div>
      {sel === b.id && <div className="cb-form" style={{ marginTop: 8 }}>
        <div><label>Nouveau mot de passe</label><input className="in" type="password" autoComplete="new-password" value={f.password} onChange={v => setF({ ...f, password: v.target.value })} /><button className="btn sm" style={{ marginTop: 6 }} disabled={f.password.length < 8} onClick={async () => { if (await run({ action: 'password', mailboxId: b.id, password: f.password }, 'Mot de passe modifié.')) setF({ ...f, password: '' }); }}>Changer</button></div>
        <div><label>Ajouter un alias (avant @{domain})</label><input className="in" value={f.alias} onChange={v => setF({ ...f, alias: v.target.value })} /><button className="btn sm" style={{ marginTop: 6 }} disabled={!f.alias} onClick={async () => { if (await run({ action: 'alias', mailboxId: b.id, localPart: f.alias }, 'Alias ajouté.')) setF({ ...f, alias: '' }); }}>Ajouter</button></div>
        <div><label>Rediriger vers</label><input className="in" type="email" value={f.destination} onChange={v => setF({ ...f, destination: v.target.value })} />
          <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={f.keepCopy} onChange={v => setF({ ...f, keepCopy: v.target.checked })} /> Garder une copie</label>
          <button className="btn sm" disabled={!f.destination.includes('@')} onClick={async () => { if (await run({ action: 'forward', mailboxId: b.id, destination: f.destination, keepCopy: f.keepCopy }, 'Redirection créée : un e-mail de confirmation peut être envoyé au destinataire.')) setF({ ...f, destination: '' }); }}>Rediriger</button></div>
        <button className="btn sm d" onClick={async () => { if (await confirm({ title: 'Supprimer cette adresse ?', message: `${b.address} et tous ses messages seront effacés.`, confirmLabel: 'Supprimer', danger: true })) run({ action: 'delete', mailboxId: b.id }, 'Adresse supprimée.'); }}>Supprimer</button>
      </div>}
    </div>)}
    {[...x.aliases.map((a: any) => ({ id: a.id, text: `${a.address} → ${a.mailbox}`, action: 'unalias' })), ...x.forwarders.map((a: any) => ({ id: a.id, text: `${a.mailbox} → ${a.destination}${a.confirmed ? '' : ' (à confirmer)'}`, action: 'unforward' }))].map(r =>
      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><small style={{ overflowWrap: 'anywhere' }}>{r.text}</small><button className="btn sm" onClick={() => run({ action: r.action, id: r.id }, 'Retiré.')}>Retirer</button></div>)}
    <h3>Nouvelle adresse</h3>
    <div className="cb-grid"><div><label>Avant @{domain}</label><input className="in" value={n.localPart} onChange={v => setN({ ...n, localPart: v.target.value })} /></div><div><label>Mot de passe</label><input className="in" type="password" autoComplete="new-password" value={n.password} onChange={v => setN({ ...n, password: v.target.value })} /></div></div>
    <button className="btn sm" disabled={!n.localPart || n.password.length < 8} onClick={async () => { if (await run({ action: 'create', ...n }, 'Adresse créée.')) setN({ localPart: '', password: '' }); }}>Créer</button>
    {x.settings && <><h3>Réglages pour votre application de messagerie</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{x.settings}</p></>}
  </div>;
}
