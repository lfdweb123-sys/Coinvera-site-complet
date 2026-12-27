'use client';
import { useState } from 'react';
import { Banknote, Landmark, ShieldCheck, RefreshCw } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { Copy, Empty, PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
// Comptes bancaires personnels (USD, GBP, EUR) : dossier → vérification d'identité → ouverture du compte → coordonnées et virements reçus.
// Les pièces envoyées sont compressées ici puis transmises une seule fois : elles ne sont jamais conservées par Coinvera.
const LABEL: Record<string, string> = { account_name: 'Titulaire', account_number: 'Numéro de compte', routing_number: 'Code de routage', iban: 'IBAN', bic: 'BIC', swift_code: 'Code SWIFT', sort_code: 'Sort code', bank_name: 'Banque', bank_address: 'Adresse de la banque' };
const BADGE: Record<string, [string, string]> = { pending: ['warn', 'Ouverture en cours'], active: ['ok', 'Actif'], failed: ['err', 'Échec'] };
const CUST: Record<string, string> = { draft: 'Vérification à envoyer', submitted: 'Vérification en cours', approved: 'Identité vérifiée', rejected: 'Vérification refusée' };
const MAX_B64 = 1_600_000;
type F = { content_base64: string; mime: string; name: string };
async function readFile(file: File): Promise<F> {
  if (file.type === 'application/pdf') { const b = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => ko(new Error('read')); r.readAsDataURL(file); }); if (b.length > MAX_B64) throw new Error('Le PDF est trop lourd (1,2 Mo maximum) : envoyez plutôt une photo.'); return { content_base64: b, mime: 'application/pdf', name: file.name }; }
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error('Formats acceptés : JPEG, PNG ou PDF.');
  const bmp = await createImageBitmap(file); let w = bmp.width, h = bmp.height; const k = Math.min(1, 1800 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  for (const q of [0.85, 0.7, 0.55, 0.4]) { const b = c.toDataURL('image/jpeg', q).split(',')[1]; if (b.length <= MAX_B64) return { content_base64: b, mime: 'image/jpeg', name: file.name }; }
  throw new Error('Cette image est trop lourde : prenez-la en plus petite résolution.');
}
function FileField({ id, label, hint, v, onChange }: { id: string; label: string; hint?: string; v: F | null; onChange: (f: F | null, err?: string) => void }) {
  return <div><label htmlFor={id}>{label}</label><input id={id} className="in" type="file" accept="image/jpeg,image/png,application/pdf" onChange={async x => { const f = x.target.files?.[0]; if (!f) return onChange(null); try { onChange(await readFile(f)); } catch (e) { x.target.value = ''; onChange(null, (e as Error).message); } }} />
    <small className="mut">{v ? `Prêt : ${v.name}` : hint ?? 'JPEG, PNG ou PDF.'}</small></div>;
}
const Field = ({ id, label, children, hint }: any) => <div><label htmlFor={id}>{label}</label>{children}{hint && <small className="mut">{hint}</small>}</div>;
function Deposits({ id }: { id: string }) {
  const d = useData(`/api/bank/accounts/${id}`), l: any[] = d.data?.deposits ?? [];
  if (d.loading) return <p className="mut">Chargement…</p>; if (!l.length) return <p className="mut" style={{ margin: 0 }}>Aucun virement reçu pour le moment.</p>;
  return <ul className="bk-dep">{l.map(x => <li key={x.id}><span>{x.at ? new Date(x.at.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</span><span className="mut">{x.sourceAmount} {x.sourceCurrency}</span><b>{Number(x.amount).toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}</b><span className={`badge ${x.credit ? 'ok' : x.pending ? 'warn' : 'info'}`}>{x.credit ? `Ajouté : ${x.credit.net} $` : x.pending ? 'En vérification' : x.status === 'received' ? 'Reçu' : x.status}</span></li>)}</ul>;
}
export default function ComptesBancaires() {
  const d = useData('/api/bank'), cust = d.data?.customer, accounts: any[] = d.data?.accounts ?? [];
  const [e, setE] = useState(''), [busy, setBusy] = useState(false), [open, setOpen] = useState('');
  const [c, setC] = useState({ first_name: '', middle_name: '', last_name: '', email: '', country: '' });
  const [k, setK] = useState<Record<string, string>>({ document_type: 'PASSPORT', tax_id_type: 'TIN' }), [idDoc, setIdDoc] = useState<F | null>(null), [selfie, setSelfie] = useState<F | null>(null);
  const [a, setA] = useState<Record<string, string>>({ currency: 'EUR', employment_status: 'EMPLOYED', source_of_income: 'SALARY' }), [bill, setBill] = useState<F | null>(null), [stmt, setStmt] = useState<F | null>(null);
  const run = async (f: () => Promise<unknown>) => { setE(''); setBusy(true); try { await f(); d.reload?.(); } catch (x: any) { setE(x?.fields && Object.keys(x.fields).length ? `${msg(x)} (${Object.keys(x.fields).join(', ')})` : msg(x)); } setBusy(false); };
  const post = (p: string, b: unknown) => api(p, { method: 'POST', body: JSON.stringify(b) });
  const set = (s: any, f: (v: any) => void) => (key: string) => (x: any) => f({ ...s, [key]: x.target.value });
  const kk = set(k, setK), aa = set(a, setA), cc = set(c, setC);
  const kycOk = ['date_of_birth', 'phone_number', 'address', 'city', 'state', 'postal_code', 'tax_id', 'document_number', 'document_issue_date', 'document_expiry_date'].every(x => (k[x] ?? '').trim()) && !!idDoc && !!selfie;
  const accOk = !!(a.income_band ?? '').trim() && !!bill && !!stmt;
  const active = accounts.filter(x => x.status === 'active').length;
  if (d.error && !d.data) return <><PageHead title="Comptes bancaires" /><p className="err" role="alert">{d.error}</p></>;
  return <div className="stack"><PageHead title="Comptes bancaires" sub="Ouvrez un compte bancaire personnel en USD, GBP ou EUR et recevez des virements bancaires." />
    <div className="mn-stats cb-stats"><Stat icon={ShieldCheck} label="Vérification d’identité" value={cust ? CUST[cust.status] ?? cust.status : 'À commencer'} /><Stat icon={Landmark} label="Comptes actifs" value={String(active)} /><Stat icon={Banknote} label="Devises" value="USD · GBP · EUR" /></div>
    <Err m={e} />
    {!cust && !d.loading && <section className="card cb-form" aria-labelledby="b1"><h2 id="b1">Étape 1 : créer votre dossier</h2><p className="mut" style={{ margin: 0 }}>Les noms doivent être identiques à ceux de votre pièce d’identité.</p>
      <div className="cb-grid"><Field id="bf" label="Prénom"><input id="bf" className="in" maxLength={80} value={c.first_name} onChange={cc('first_name')} /></Field><Field id="bm" label="Deuxième prénom (facultatif)"><input id="bm" className="in" maxLength={80} value={c.middle_name} onChange={cc('middle_name')} /></Field><Field id="bl" label="Nom"><input id="bl" className="in" maxLength={80} value={c.last_name} onChange={cc('last_name')} /></Field>
        <Field id="be" label="Adresse e-mail" hint="Un seul dossier par adresse."><input id="be" className="in" type="email" autoComplete="email" value={c.email} onChange={cc('email')} /></Field><Field id="bc" label="Pays de résidence" hint="Code à 2 lettres (FR, ES, GB…)."><input id="bc" className="in" maxLength={2} value={c.country} onChange={x => setC({ ...c, country: x.target.value.toUpperCase() })} /></Field></div>
      <button className="btn p" disabled={busy || !c.first_name.trim() || !c.last_name.trim() || !/^\S+@\S+\.\S+$/.test(c.email) || c.country.length !== 2} onClick={() => run(() => post('/api/bank/customer', c))}>{busy ? 'Création…' : 'Créer mon dossier'}</button></section>}
    {cust && ['draft', 'rejected'].includes(cust.status) && <section className="card cb-form" aria-labelledby="b2"><h2 id="b2">Étape 2 : vérification d’identité</h2>
      {cust.status === 'rejected' && <p className="err" role="alert">Vérification refusée{cust.reason ? ` : ${cust.reason}` : ''}. Corrigez puis renvoyez le dossier.</p>}
      <p className="mut" style={{ margin: 0 }}>Vous devez avoir 18 ans ou plus. Vos pièces sont transmises une seule fois pour la vérification et ne sont pas conservées par Coinvera.</p>
      <div className="cb-grid"><Field id="kd" label="Date de naissance"><input id="kd" className="in" type="date" value={k.date_of_birth ?? ''} onChange={kk('date_of_birth')} /></Field><Field id="kp" label="Téléphone" hint="Format international : +34600111222."><input id="kp" className="in" inputMode="tel" value={k.phone_number ?? ''} onChange={kk('phone_number')} /></Field><Field id="ka" label="Adresse"><input id="ka" className="in" maxLength={200} value={k.address ?? ''} onChange={kk('address')} /></Field>
        <Field id="kc" label="Ville"><input id="kc" className="in" value={k.city ?? ''} onChange={kk('city')} /></Field><Field id="ks" label="État ou région"><input id="ks" className="in" value={k.state ?? ''} onChange={kk('state')} /></Field><Field id="kz" label="Code postal"><input id="kz" className="in" value={k.postal_code ?? ''} onChange={kk('postal_code')} /></Field>
        <Field id="kt" label="Numéro fiscal"><input id="kt" className="in" value={k.tax_id ?? ''} onChange={kk('tax_id')} /></Field><Field id="ky" label="Type de numéro fiscal" hint="Par exemple TIN."><input id="ky" className="in" value={k.tax_id_type ?? ''} onChange={kk('tax_id_type')} /></Field>
        <Field id="kx" label="Type de pièce"><select id="kx" className="in" value={k.document_type} onChange={kk('document_type')}><option value="PASSPORT">Passeport</option><option value="NATIONAL_ID">Carte nationale d’identité</option><option value="DRIVERS_LICENSE">Permis de conduire</option></select></Field>
        <Field id="kn" label="Numéro de la pièce"><input id="kn" className="in" value={k.document_number ?? ''} onChange={kk('document_number')} /></Field><Field id="ki" label="Date de délivrance"><input id="ki" className="in" type="date" value={k.document_issue_date ?? ''} onChange={kk('document_issue_date')} /></Field><Field id="ke" label="Date d’expiration"><input id="ke" className="in" type="date" value={k.document_expiry_date ?? ''} onChange={kk('document_expiry_date')} /></Field>
        <FileField id="kf" label="Photo de la pièce d’identité" v={idDoc} onChange={(f, er) => { setIdDoc(f); if (er) setE(er); }} /><FileField id="kse" label="Selfie" hint="Votre visage, bien éclairé." v={selfie} onChange={(f, er) => { setSelfie(f); if (er) setE(er); }} /></div>
      <button className="btn p" disabled={busy || !kycOk} onClick={() => run(async () => { await post('/api/bank/customer/kyc', { ...k, id_document: { content_base64: idDoc!.content_base64, mime: idDoc!.mime }, selfie: { content_base64: selfie!.content_base64, mime: selfie!.mime } }); setIdDoc(null); setSelfie(null); })}>{busy ? 'Envoi…' : 'Envoyer pour vérification'}</button></section>}
    {cust?.status === 'submitted' && <section className="card cb-form"><h2>Vérification en cours</h2><p className="mut" style={{ margin: 0 }}>Votre dossier est à l’étude. Vous serez prévenu dès qu’il est approuvé.</p><button className="btn" onClick={() => d.reload?.()}><RefreshCw size={16} aria-hidden /> Actualiser</button></section>}
    {cust?.status === 'approved' && <section className="card cb-form" aria-labelledby="b3"><h2 id="b3">Ouvrir un compte bancaire</h2><p className="mut" style={{ margin: 0 }}>Un compte par devise. Certaines devises ne sont pas proposées selon le pays de résidence.</p>
      <div className="cb-grid"><Field id="ac" label="Devise"><select id="ac" className="in" value={a.currency} onChange={aa('currency')}>{['EUR', 'GBP', 'USD'].map(x => <option key={x} value={x}>{x}</option>)}</select></Field><Field id="ae" label="Situation professionnelle" hint="Par exemple EMPLOYED."><input id="ae" className="in" value={a.employment_status ?? ''} onChange={aa('employment_status')} /></Field><Field id="as" label="Origine des revenus" hint="Par exemple SALARY."><input id="as" className="in" value={a.source_of_income ?? ''} onChange={aa('source_of_income')} /></Field>
        <Field id="ai" label="Tranche de revenus annuels" hint="Par exemple 20000-50000."><input id="ai" className="in" value={a.income_band ?? ''} onChange={aa('income_band')} /></Field><FileField id="ab" label="Justificatif de domicile" hint="Facture de moins de 3 mois." v={bill} onChange={(f, er) => { setBill(f); if (er) setE(er); }} /><FileField id="at" label="Relevé bancaire récent" v={stmt} onChange={(f, er) => { setStmt(f); if (er) setE(er); }} /></div>
      <button className="btn p" disabled={busy || !accOk} onClick={() => run(async () => { await post('/api/bank/accounts', { ...a, utility_bill: { content_base64: bill!.content_base64, mime: bill!.mime }, bank_statement: { content_base64: stmt!.content_base64, mime: stmt!.mime } }); setBill(null); setStmt(null); })}>{busy ? 'Envoi…' : 'Demander l’ouverture'}</button></section>}
    <h2 style={{ margin: '8px 0 0' }}>Mes comptes</h2>
    {d.data?.commission && <p className="mut" style={{ margin: 0 }}>Les virements reçus sont ajoutés à votre solde Coinvera après vérification, moins une commission de {(d.data.commission.bps / 100).toLocaleString('fr-FR')} %{d.data.commission.flat > 0 ? ` + ${Number(d.data.commission.flat).toLocaleString('fr-FR')} $` : ''}.</p>}
    {d.loading ? <div className="mn-grid">{[0, 1].map(i => <div key={i} className="card skel" style={{ height: 160 }} />)}</div> : !accounts.length ? <div className="card"><Empty title="Aucun compte bancaire" hint="Vos comptes apparaîtront ici avec leurs coordonnées une fois ouverts." /></div>
      : <div className="mn-grid">{accounts.map(o => { const [cls, label] = BADGE[o.status] ?? ['info', o.status]; return <article key={o.id} className="card mn-card cb-card"><header><span className="mn-type"><Landmark size={15} aria-hidden /> Compte {o.currency}</span><span className={`badge ${cls}`}>{label}</span></header>
        {o.status === 'pending' && <p className="mut" style={{ margin: 0 }}>Ouverture en cours : les coordonnées apparaîtront ici dès que le compte sera actif.</p>}
        {o.status === 'failed' && <p className="err" style={{ margin: 0 }}>{o.reason || 'L’ouverture a échoué.'} Vous pouvez refaire la demande pour cette devise.</p>}
        {o.status === 'active' && <><dl className="cb-dl">{Object.entries(o.details).map(([key, v]) => <div key={key}><dt>{LABEL[key] ?? key}</dt><dd>{String(v)} <Copy text={String(v)} /></dd></div>)}</dl>
          <button className="btn" onClick={() => setOpen(open === o.id ? '' : o.id)}>{open === o.id ? 'Masquer les virements' : 'Virements reçus'}</button>{open === o.id && <Deposits id={o.id} />}</>}</article>; })}</div>}</div>;
}
