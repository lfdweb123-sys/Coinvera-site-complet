'use client';
import { useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';
const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString('fr-FR') : '');
const ST: Record<string, [string, string]> = { active: ['ok', 'Actif'], pending: ['warn', 'En cours'], processing: ['info', 'En cours'], manual: ['warn', 'En vérification'], waiting: ['info', 'En cours'], transferring: ['info', 'Transfert en cours'], done: ['ok', 'Terminé'], failed: ['bad', 'Échoué, remboursé'] };
const Badge = ({ s }: { s: string }) => <span className={'badge ' + (ST[s]?.[0] ?? 'info')}>{ST[s]?.[1] ?? s}</span>;
const KIND: Record<string, string> = { domain: 'Achat de domaine', renewal: 'Renouvellement', mail: 'Offre e-mail', mail_renewal: 'Renouvellement e-mail', transfer: 'Transfert de domaine' };
const EMPTY = { firstName: '', lastName: '', email: '', dial: '', phone: '', address: '', city: '', state: '', zip: '', country: 'BJ', organization: false };
const COUNTRIES = ['BE', 'BF', 'BJ', 'CA', 'CD', 'CG', 'CH', 'CI', 'CM', 'DE', 'ES', 'FR', 'GA', 'GB', 'GH', 'GN', 'IT', 'LU', 'MA', 'ML', 'NE', 'NG', 'NL', 'PT', 'SN', 'TG', 'TN', 'US'];
const names = new Intl.DisplayNames(['fr'], { type: 'region' });

export default function Domaines() {
  const d = useData('/api/hosting/domains'), confirm = useConfirm();
  const [q, setQ] = useState(''), [results, setResults] = useState<any[] | null>(null), [pick, setPick] = useState<any>(null), [o, setO] = useState<any>(EMPTY), [auto, setAuto] = useState(false), [req, setReq] = useState(newId);
  const [alts, setAlts] = useState<string[]>([]), [move, setMove] = useState({ domain: '', code: '' });
  const [open, setOpen] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const search = async (name = q.trim()) => { setE(''); setOk(''); setPick(null); setAlts([]); setBusy(true); try { const r = await api('/api/hosting/domains?search=' + encodeURIComponent(name)); setResults(r.results); setAlts(r.alternatives ?? []); } catch (x) { setE(msg(x)); } setBusy(false); };
  const quoteMove = async () => { setE(''); setOk(''); setResults(null); setBusy(true); try { const r = await api('/api/hosting/domains?transfer=' + encodeURIComponent(move.domain.trim().toLowerCase())); if (r.priceUnits) setPick({ ...r, transfer: true }); else setE('Cette extension ne peut pas être transférée ici.'); } catch (x) { setE(msg(x)); } setBusy(false); };
  const filled = ['firstName', 'lastName', 'email', 'dial', 'phone', 'address', 'city', 'state', 'zip'].every(k => String(o[k]).trim());
  const buy = async () => {
    if (!(await confirm({ title: 'Acheter ce domaine ?', message: pick.transfer ? `${pick.domain} : ${money(pick.priceUnits)} débités de votre solde pour le transfert.` : `${pick.domain} : ${money(pick.priceUnits)} pour ${pick.years} an(s), débités de votre solde. Renouvellement : ${money(pick.renewUnits)} (prix actuel).`, confirmLabel: 'Acheter' }))) return;
    setE(''); setOk(''); setBusy(true);
    try { const r = await api('/api/hosting/domains', { method: 'POST', body: JSON.stringify({ domain: pick.domain, ...(pick.transfer ? { transfer: true, code: move.code.trim() } : { years: pick.years }), requestId: req, maxUnits: pick.priceUnits, autoRenew: auto, owner: { ...o, phone: o.phone.replace(/\D/g, ''), dial: o.dial.replace(/\D/g, '') } }) });
      if (r.status === 'failed') setE('L’achat a échoué : le montant a été remis sur votre solde.'); else setOk(r.status === 'done' ? 'Domaine enregistré.' : r.status === 'transferring' ? 'Transfert lancé : vous serez prévenu à la fin.' : 'Commande en cours : elle se termine toute seule, vous serez prévenu.');
      setPick(null); setResults(null); setReq(newId()); d.reload(); }
    catch (x: any) { setE(msg(x)); if (x?.status && x.status < 500) setReq(newId()); d.reload(); }
    setBusy(false);
  };
  return <div className="stack"><PageHead title="Noms de domaine" sub="Recherchez, achetez et gérez vos domaines." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {d.data && !d.data.enabled && <section className="card"><Empty title="Bientôt disponible" hint="Ce service n’est pas encore ouvert." /></section>}
    {d.data?.enabled && <section className="card cb-form" aria-labelledby="s1"><h2 id="s1">Trouver un domaine</h2>
      <input className="in" aria-label="Nom recherché" placeholder="monentreprise" value={q} onChange={x => setQ(x.target.value)} onKeyDown={x => x.key === 'Enter' && q.trim() && search()} />
      <button className="btn p" disabled={busy || !q.trim()} onClick={() => search()}>{busy ? 'Patientez…' : 'Rechercher'}</button>
      {results?.map(r => <div key={r.domain} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <span style={{ overflowWrap: 'anywhere' }}><b>{r.domain}</b><br /><small className="mut">{r.available ? `${money(r.priceUnits)} la première année, puis ${money(r.renewUnits)} par an` : 'Indisponible'}</small></span>
        {r.available && <button className="btn sm" onClick={() => setPick({ domain: r.domain, options: r.years, ...r.years[0] })}>Choisir</button>}</div>)}
      {!!alts.length && <p style={{ margin: 0 }}>Autres idées : {alts.map(a => <button key={a} className="btn sm" style={{ marginRight: 6, marginTop: 6 }} onClick={() => { setQ(a); search(a); }}>{a}</button>)}</p>}
    </section>}
    {d.data?.enabled && <section className="card cb-form" aria-labelledby="s5"><h2 id="s5">Transférer un domaine vers Coinvera</h2>
      <p className="mut">Déverrouillez d’abord le domaine chez votre vendeur actuel et demandez-lui le code de transfert.</p>
      <div className="cb-grid"><div><label htmlFor="td">Domaine</label><input id="td" className="in" placeholder="monentreprise.com" value={move.domain} onChange={x => { setMove({ ...move, domain: x.target.value }); setPick(null); }} /></div>
        <div><label htmlFor="tc">Code de transfert</label><input id="tc" className="in" autoComplete="off" value={move.code} onChange={x => setMove({ ...move, code: x.target.value })} /></div></div>
      <button className="btn" disabled={busy || !move.domain.includes('.') || move.code.trim().length < 3} onClick={quoteMove}>Voir le prix</button>
    </section>}
    {pick && <section className="card cb-form" aria-labelledby="s2"><h2 id="s2">Titulaire de {pick.domain}</h2>
      {pick.options?.length > 1 && <div><label htmlFor="yr">Durée</label><select id="yr" className="in" value={pick.years} onChange={x => setPick({ ...pick, ...pick.options.find((y: any) => y.years === Number(x.target.value)) })}>{pick.options.map((y: any) => <option key={y.years} value={y.years}>{y.years} an(s) : {money(y.priceUnits)}</option>)}</select></div>}
      <p className="mut">Le domaine est enregistré à ces coordonnées : indiquez des informations exactes.</p>
      <OwnerFields value={o} onChange={setO} />
      <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={auto} onChange={x => setAuto(x.target.checked)} /> <span>J’accepte le renouvellement automatique depuis mon solde, au prix en vigueur.</span></label>
      <button className="btn p" disabled={busy || !filled} onClick={buy}>{busy ? 'Patientez…' : `Acheter pour ${money(pick.priceUnits)}`}</button>
    </section>}
    <section className="card cb-form" aria-labelledby="s3"><h2 id="s3">Mes domaines</h2>
      {!d.data?.domains.length && <Empty title="Aucun domaine pour le moment" />}
      {d.data?.domains.map((x: any) => <div key={x.domain} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b style={{ overflowWrap: 'anywhere' }}>{x.domain}</b><Badge s={x.status} /></div>
        <small className="mut">{x.expiresAt ? `Expire le ${day(x.expiresAt)}` : ''}</small>
        {x.status === 'active' && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setOpen(open === x.domain ? '' : x.domain)}>{open === x.domain ? 'Fermer' : 'Gérer'}</button>}
        {x.needsCode && <CodeAgain domain={x.domain} onDone={d.reload} />}
        {open === x.domain && <Manage domain={x.domain} onChange={d.reload} />}
      </div>)}
    </section>
    {!!d.data?.orders.length && <section className="card cb-form" aria-labelledby="s4"><h2 id="s4">Historique des commandes</h2>
      {d.data.orders.map((x: any, i: number) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 8 }}><span>{KIND[x.kind] ?? x.kind} · {x.domain}<br /><small className="mut">{day(new Date(x.createdAtMs).toISOString())} · {money(x.priceUnits ?? 0)}</small></span><Badge s={x.status} /></div>)}
    </section>}
  </div>;
}

function OwnerFields({ value: o, onChange }: { value: any; onChange: (v: any) => void }) {
  const set = (k: string) => (x: any) => onChange({ ...o, [k]: x.target.value });
  const field = (k: string, label: string, type = 'text', mode?: any) => <div><label htmlFor={'o' + k}>{label}</label><input id={'o' + k} className="in" type={type} inputMode={mode} value={o[k]} onChange={set(k)} /></div>;
  return <><div className="cb-grid">{field('firstName', 'Prénom')}{field('lastName', 'Nom')}{field('email', 'E-mail', 'email')}{field('dial', 'Indicatif (229)', 'text', 'numeric')}{field('phone', 'Téléphone', 'tel', 'tel')}{field('address', 'Adresse')}{field('city', 'Ville')}{field('state', 'Région ou département')}{field('zip', 'Code postal')}
    <div><label htmlFor="oc">Pays</label><select id="oc" className="in" value={o.country} onChange={set('country')}>{COUNTRIES.map(c => <option key={c} value={c}>{names.of(c)}</option>)}</select></div></div>
    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={o.organization} onChange={x => onChange({ ...o, organization: x.target.checked })} /> <span>Le titulaire est une organisation.</span></label></>;
}
function CodeAgain({ domain, onDone }: { domain: string; onDone: () => void }) {
  const [code, setCode] = useState(''), [e, setE] = useState('');
  return <div style={{ marginTop: 8 }}><p className="mut">Le code de transfert a été refusé. Vérifiez que le domaine est déverrouillé, puis saisissez le code.</p><Err m={e} />
    <div style={{ display: 'flex', gap: 8 }}><input className="in" aria-label="Code de transfert" value={code} onChange={x => setCode(x.target.value)} /><button className="btn sm" disabled={code.trim().length < 3} onClick={async () => { setE(''); try { await api('/api/hosting/domains', { method: 'PATCH', body: JSON.stringify({ domain, action: 'code', code: code.trim() }) }); onDone(); } catch (x) { setE(msg(x)); } }}>Envoyer</button></div></div>;
}

function Manage({ domain, onChange }: { domain: string; onChange: () => void }) {
  const d = useData('/api/hosting/domains?domain=' + domain), z = useData('/api/hosting/dns?domain=' + domain), confirm = useConfirm();
  const [fw, setFw] = useState({ url: '', redirect: '301' }), [moveTo, setMoveTo] = useState(''), [owner, setOwner] = useState<any>(null);
  const [ns, setNs] = useState<string | null>(null), [rec, setRec] = useState({ type: 'A', name: '@', content: '' }), [code, setCode] = useState(''), [e, setE] = useState(''), [ok, setOk] = useState('');
  const run = async (url: string, method: string, body: any, done = 'Modification envoyée.') => { setE(''); setOk(''); try { const r = await api(url, { method, body: JSON.stringify({ domain, ...body }) }); setOk(done); d.reload(); z.reload(); onChange(); return r; } catch (x) { setE(msg(x)); } };
  const patch = (body: any, done?: string) => run('/api/hosting/domains', 'PATCH', body, done);
  const i = d.data; if (!i) return <p className="mut">{d.error || 'Chargement…'}</p>;
  const nsText = ns ?? (i.nameServers ?? []).join('\n');
  return <div className="cb-form" style={{ marginTop: 10 }}>
    <p className="mut" style={{ margin: 0 }}>Enregistré le {day(i.registeredAt)} · expire le {day(i.expiresAt)}<br />Titulaire : {i.owner?.firstName} {i.owner?.lastName} ({i.owner?.email})</p>
    <Err m={e || z.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={!!i.autoRenew} onChange={x => patch({ action: 'autoRenew', on: x.target.checked })} /> Renouvellement automatique</label>
    {i.lockable && <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={!!i.locked} onChange={x => patch({ action: 'lock', on: x.target.checked })} /> Verrouillage contre le transfert</label>}
    {i.privacyAllowed && <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={!!i.privacy} onChange={x => patch({ action: 'privacy', on: x.target.checked })} /> Masquer mes coordonnées publiques (WHOIS)</label>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button className="btn sm" onClick={async () => { if (await confirm({ title: 'Renouveler ?', message: 'Le prix en vigueur est débité de votre solde.', confirmLabel: 'Renouveler' })) patch({ action: 'renew' }, 'Renouvellement demandé.'); }}>Renouveler</button>
      <button className="btn sm" onClick={async () => { const r = await patch({ action: 'authCode' }, ''); if (r?.authCode) setCode(r.authCode); }}>Code de transfert</button></div>
    {code && <p>Code de transfert : <code style={{ overflowWrap: 'anywhere' }}>{code}</code></p>}
    <div><label htmlFor={'ns' + domain}>Serveurs de noms (un par ligne)</label><textarea id={'ns' + domain} className="in" rows={3} value={nsText} onChange={x => setNs(x.target.value)} />
      <button className="btn sm" style={{ marginTop: 6 }} disabled={ns === null} onClick={() => patch({ action: 'nameservers', nameServers: nsText.split(/\s+/).filter(Boolean) })}>Enregistrer</button></div>
    <h3>Redirection du domaine</h3>
    {i.forwarding ? <p style={{ margin: 0, overflowWrap: 'anywhere' }}>Vers {i.forwarding.url} <button className="btn sm" onClick={() => patch({ action: 'unforward' })}>Retirer</button></p>
      : <><input className="in" type="url" aria-label="Adresse de destination" placeholder="https://" value={fw.url} onChange={x => setFw({ ...fw, url: x.target.value })} />
        <select className="in" aria-label="Type de redirection" value={fw.redirect} onChange={x => setFw({ ...fw, redirect: x.target.value })}><option value="301">Permanente</option><option value="302">Temporaire</option></select>
        <button className="btn sm" disabled={!/^https?:\/\/.+\..+/.test(fw.url)} onClick={() => patch({ action: 'forward', url: fw.url, redirect: fw.redirect })}>Rediriger</button></>}
    <h3>Titulaire</h3>
    {!owner ? <button className="btn sm" onClick={() => setOwner({ ...EMPTY, ...i.owner })}>Modifier</button>
      : <><OwnerFields value={owner} onChange={setOwner} /><button className="btn sm" onClick={async () => { if (await confirm({ title: 'Changer le titulaire ?', message: 'Le registre peut demander une confirmation par e-mail et bloquer un transfert pendant 60 jours.', confirmLabel: 'Changer' })) { await patch({ action: 'owner', owner: { ...owner, phone: String(owner.phone).replace(/\D/g, ''), dial: String(owner.dial).replace(/\D/g, '') } }); setOwner(null); } }}>Enregistrer</button></>}
    <h3>Céder vers un autre compte du même vendeur</h3>
    <div style={{ display: 'flex', gap: 8 }}><input className="in" type="email" aria-label="E-mail du nouveau compte" placeholder="E-mail du nouveau compte" value={moveTo} onChange={x => setMoveTo(x.target.value)} />
      <button className="btn sm d" disabled={!moveTo.includes('@')} onClick={async () => { if (await confirm({ title: 'Céder ce domaine ?', message: `Le domaine quittera votre espace pour le compte ${moveTo}.`, confirmLabel: 'Céder', danger: true })) patch({ action: 'moveOut', email: moveTo }, 'Demande envoyée.'); }}>Céder</button></div>
    {!!i.snapshots?.length && <details><summary>Sauvegardes DNS</summary>{i.snapshots.map((s_: any) => <p key={s_.id} style={{ margin: '6px 0' }}>{new Date(s_.createdAt).toLocaleString('fr-FR')} <button className="btn sm" onClick={async () => { if (await confirm({ title: 'Restaurer ?', message: 'Les réglages DNS actuels seront remplacés par cette sauvegarde.', confirmLabel: 'Restaurer' })) patch({ action: 'restore', snapshot: s_.id }, 'Sauvegarde restaurée.'); }}>Restaurer</button></p>)}</details>}
    <h3>Enregistrements DNS</h3>
    {z.data?.records.map((r: any, k: number) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
      <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}><b>{r.type}</b> {r.name}<br /><small className="mut">{r.content}</small></span>
      <button className="btn sm d" onClick={async () => { if (await confirm({ title: 'Supprimer ?', message: `${r.type} ${r.name} : ${r.content}`, confirmLabel: 'Supprimer', danger: true })) run('/api/hosting/dns', 'POST', { action: 'delete', type: r.type, name: r.name, content: r.content }); }}>Supprimer</button></div>)}
    <div className="cb-grid"><div><label>Type</label><select className="in" value={rec.type} onChange={x => setRec({ ...rec, type: x.target.value })}>{['A', 'AAAA', 'CNAME', 'ALIAS', 'MX', 'TXT', 'NS', 'SRV', 'CAA'].map(t => <option key={t}>{t}</option>)}</select></div>
      <div><label>Nom</label><input className="in" value={rec.name} onChange={x => setRec({ ...rec, name: x.target.value })} /></div>
      <div><label>Valeur</label><input className="in" value={rec.content} onChange={x => setRec({ ...rec, content: x.target.value })} /></div></div>
    <button className="btn sm" disabled={!rec.content.trim()} onClick={() => run('/api/hosting/dns', 'POST', { action: 'add', ...rec, content: rec.content.trim() }, 'Enregistrement ajouté. La propagation peut prendre quelques heures.')}>Ajouter</button>
    {!!z.data?.mail.length && <><h3>Configuration e-mail</h3>
      {z.data.mail.map((m: any, k: number) => <p key={k} style={{ margin: 0, overflowWrap: 'anywhere' }}><b>{m.type}</b> {m.name} : {m.content} <span className={'badge ' + (m.present ? 'ok' : m.conflict ? 'warn' : 'info')}>{m.present ? 'En place' : m.conflict ? 'Différent' : 'Absent'}</span></p>)}
      <button className="btn sm" onClick={async () => { if (await confirm({ title: 'Configurer les e-mails ?', message: 'Les enregistrements marqués « Différent » seront remplacés. Une copie de vos réglages actuels est conservée.', confirmLabel: 'Configurer' })) run('/api/hosting/dns', 'POST', { action: 'mail' }, 'Configuration envoyée.'); }}>Configurer</button></>}
  </div>;
}
