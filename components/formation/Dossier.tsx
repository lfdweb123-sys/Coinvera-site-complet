'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money, newId } from '@/components/comms/Messaging';
import { docSlots, Dossier, Form, Person } from '@/lib/formation/forms';
import { validate } from '@/lib/formation/validate';
import { CLIENT_EDIT, EDITABLE, STATUS } from '@/lib/formation/status';
import { Fields } from './Fields';
import { StatusBadge } from './Status';

const STEPS = ['Entreprise', 'Personnes', 'Documents', 'Récapitulatif'];
const newPerson = (): Person => ({ id: newId().replace(/[^a-z0-9]/g, '').slice(0, 12), kind: 'individual', director: true, shareholder: true, percent: '', data: {} });

export default function FormationDossier({ id }: { id: string }) {
  const url = `/api/formation/${encodeURIComponent(id)}`, d = useData(url);
  const confirm = useConfirm();
  const [o, setO] = useState<any>(null), [data, setData] = useState<Dossier | null>(null), [n, setN] = useState(0);
  const [e, setE] = useState(''), [saved, setSaved] = useState(''), [busy, setBusy] = useState(false), [quote, setQuote] = useState<any>(null), [terms, setTerms] = useState(false), [text, setText] = useState('');
  const form: Form | undefined = d.data?.form;
  const dirty = useRef<Dossier | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), chain = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { if (d.data && !data) { setO(d.data.order); const x: Dossier = d.data.order.data; setData({ company: x.company, people: x.people.length ? x.people : [newPerson()] }); } }, [d.data, data]);
  const post = useCallback((body: object) => api(url, { method: 'POST', body: JSON.stringify(body) }), [url]);
  // Enregistrement automatique : les envois sont mis à la file, le plus récent gagne.
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    chain.current = chain.current.then(async () => {
      const x = dirty.current; if (!x) return; dirty.current = null;
      try { setSaved('Enregistrement…'); setO(await post({ action: 'save', data: x })); setSaved('Brouillon enregistré'); setE(''); }
      catch (err) { dirty.current ??= x; setSaved(''); setE(msg(err)); throw err; }
    }).catch(() => {});
    return chain.current;
  }, [post]);
  useEffect(() => () => { if (dirty.current) flush(); }, [flush]);
  const edit = (next: Dossier) => { setData(next); setQuote(null); dirty.current = next; setSaved(''); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(flush, 1200); };
  if (!o || !data || !form) return <div className="stack"><PageHead title="Dossier" /><Err m={d.error} /></div>;

  const editable = CLIENT_EDIT.includes(o.status), draft = EDITABLE.includes(o.status), check = validate(form, data, o.files);
  const run = async (f: () => Promise<void>) => { setE(''); setBusy(true); try { await f(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const setPerson = (i: number, p: Partial<Person>) => edit({ ...data, people: data.people.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const send = (slot: string, file: File | undefined) => file && run(async () => {
    if (file.size > 4 * 1024 * 1024) throw new Error('formation_file_size');
    await flush(); const body = new FormData(); body.set('slot', slot); body.set('file', file);
    setO(await api(url, { method: 'POST', body }));
  });
  const get = (f: any) => run(() => downloadFile(`${url}/files/${f.id}`));
  const askPrice = () => run(async () => { await flush(); setQuote(await post({ action: 'quote' })); });
  const pay = () => run(async () => {
    if (!(await confirm({ title: 'Payer le dossier ?', message: `${money(quote.priceUnits)} seront pris sur votre solde.`, confirmLabel: 'Payer' }))) return;
    await flush(); setO(await post({ action: 'pay', maxUnits: quote.priceUnits, termsAccepted: terms }));
  });
  const cancel = () => run(async () => { if (!(await confirm({ title: 'Annuler le dossier ?', message: o.status === 'paid' ? 'Le montant revient sur votre solde.' : 'Le dossier sera fermé.', confirmLabel: 'Oui', danger: true }))) return; setO(await post({ action: 'cancel' })); });
  const resubmit = () => run(async () => { await flush(); setO(await post({ action: 'resubmit' })); });
  const sendText = () => run(async () => { setO(await post({ action: 'message', text })); setText(''); });

  const fileRow = (f: any, removable: boolean) => <div key={f.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><small style={{ overflowWrap: 'anywhere' }}>{f.name}</small><button className="btn sm" disabled={busy} onClick={() => get(f)}>Télécharger</button>{removable && <button className="btn sm d" disabled={busy} onClick={() => run(async () => setO(await post({ action: 'removeFile', fileId: f.id })))}>Retirer</button>}</div>;
  const nav = <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>{n > 0 ? <button className="btn" onClick={() => setN(n - 1)}>Retour</button> : <span />}{n < 3 && <button className="btn p" onClick={() => { flush(); setN(n + 1); }}>Continuer</button>}</div>;
  const finals = o.files.filter((f: any) => f.by === 'admin');

  return <div className="stack"><PageHead title={data.company.name1 || 'Nouveau dossier'} sub={`${o.country} · ${o.title}`} />
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><StatusBadge s={o.status} /><small className="mut" role="status">{saved}</small></div>
    <Err m={e} />
    {finals.length > 0 && <section className="card cb-form"><h2>Vos documents officiels</h2>{finals.map((f: any) => fileRow(f, false))}</section>}
    {editable && <>
      <nav aria-label="Étapes" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{STEPS.map((s, i) => <button key={s} className={`btn sm${i === n ? ' p' : ''}`} aria-current={i === n ? 'step' : undefined} onClick={() => { flush(); setN(i); }}>{i + 1}. {s}</button>)}</nav>
      {n === 0 && <section className="card cb-form"><h2>Entreprise</h2><Fields prefix="c" fields={form.company} values={data.company} onChange={company => edit({ ...data, company })} />{nav}</section>}
      {n === 1 && <section className="card cb-form"><h2>Personnes</h2><p className="mut">Ajoutez chaque {form.shareholderLabel.toLowerCase()} et {form.directorLabel.toLowerCase()}. Le total des parts doit faire 100 %.</p>
        {data.people.map((p, i) => <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>Personne {i + 1}</b>{data.people.length > 1 && <button className="btn sm d" onClick={() => edit({ ...data, people: data.people.filter((_, j) => j !== i) })}>Retirer</button>}</div>
          <div className="cb-grid">
            <div><label htmlFor={`k-${p.id}`}>Nature</label><select id={`k-${p.id}`} className="in" value={p.kind} onChange={x => setPerson(i, { kind: x.target.value as Person['kind'], data: {}, ...(x.target.value === 'company' ? { director: false, shareholder: true } : {}) })}><option value="individual">Personne physique</option><option value="company">Société</option></select></div>
            {p.shareholder && <div><label htmlFor={`p-${p.id}`}>Parts détenues (%)</label><input id={`p-${p.id}`} className="in" type="number" min="0" max="100" step="any" inputMode="decimal" value={p.percent} onChange={x => setPerson(i, { percent: x.target.value })} /></div>}
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={p.shareholder} onChange={x => setPerson(i, { shareholder: x.target.checked })} /><span>{form.shareholderLabel}</span></label>
            {p.kind === 'individual' && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={p.director} onChange={x => setPerson(i, { director: x.target.checked })} /><span>{form.directorLabel}</span></label>}
          </div>
          {p.shareholder && Number(p.percent) > 25 && <small className="mut">Cette personne sera déclarée bénéficiaire effectif (plus de 25 %).</small>}
          <Fields prefix={p.id} fields={p.kind === 'company' ? form.corporate : form.person} values={p.data} onChange={v => setPerson(i, { data: v })} />
        </div>)}
        {data.people.length < 10 && <button className="btn" onClick={() => edit({ ...data, people: [...data.people, { ...newPerson(), director: false }] })}>Ajouter une personne</button>}
        {nav}</section>}
      {n === 2 && <section className="card cb-form"><h2>Documents</h2><p className="mut">PDF, JPG ou PNG, 4 Mo au maximum par fichier. Vos fichiers sont chiffrés.</p>
        {docSlots(form, data).map(s => { const got = o.files.filter((f: any) => f.key === s.key && f.by === 'client'); return <div key={s.key} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 6 }}>
          <label htmlFor={'f-' + s.key}>{s.label}{!s.required && <span className="mut"> (facultatif)</span>}</label>
          <small className="mut">{s.origin === 'legal' ? 'Exigé par le registre ou la loi.' : 'Demandé par le prestataire.'}{s.help ? ' ' + s.help : ''}</small>
          {got.map((f: any) => fileRow(f, true))}
          <input id={'f-' + s.key} className="in" type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={x => { send(s.key, x.target.files?.[0]); x.target.value = ''; }} />
        </div>; })}
        {nav}</section>}
      {n === 3 && <section className="card cb-form"><h2>Récapitulatif</h2>
        {form.company.filter(x => data.company[x.key]).map(x => <div key={x.key}><small className="mut">{x.label}</small><br />{x.options?.find(y => y[0] === data.company[x.key])?.[1] ?? (x.type === 'check' ? 'Oui' : data.company[x.key])}</div>)}
        {data.people.map((p, i) => <div key={p.id}><small className="mut">Personne {i + 1}</small><br />{p.kind === 'company' ? p.data.legalName : [p.data.firstName, p.data.lastName].join(' ')} · {[p.director && form.directorLabel, p.shareholder && `${p.percent} %`].filter(Boolean).join(' · ')}</div>)}
        <div><small className="mut">Documents</small><br />{o.files.filter((f: any) => f.by === 'client').length} fichier(s)</div>
        {(check.info.length > 0 || check.docs.length > 0) && <div role="status"><b>À compléter</b><ul>{[...check.info, ...check.docs].slice(0, 30).map((x, i) => <li key={i}>{x.where} : {x.message}</li>)}</ul></div>}
        {draft && check.status === 'ready_for_payment' && (quote ? <div style={{ display: 'grid', gap: 8 }}>
          <div>Frais officiels estimés : {quote.officialEur.toLocaleString('fr-FR')} €<br />Service de création : {quote.serviceEur.toLocaleString('fr-FR')} €<br /><b>Total : {quote.totalEur.toLocaleString('fr-FR')} € ({money(quote.priceUnits)})</b></div>
          <div className="mut"><b>Conditions du service</b><ul>
            <li>Vos informations et documents sont exacts et vous avez le droit de les fournir.</li>
            <li>L’immatriculation est décidée par le registre : ni l’acceptation, ni le délai, ni un compte bancaire, ni un numéro fiscal ne sont garantis.</li>
            <li>Vous pouvez annuler avec remboursement intégral tant que la vérification n’a pas commencé. Après transmission au prestataire, les frais déjà engagés ne sont pas remboursés.</li>
            <li>Les frais annuels (renouvellement, adresse, comptabilité, déclarations) ne sont pas compris.</li></ul></div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={terms} onChange={x => setTerms(x.target.checked)} /><span>J’accepte les conditions du service</span></label>
          <button className="btn p" disabled={busy || !terms} onClick={pay}>Payer</button>
        </div> : <button className="btn p" disabled={busy} onClick={askPrice}>Voir le prix</button>)}
        {o.status === 'additional_info' && <button className="btn p" disabled={busy || check.status !== 'ready_for_payment'} onClick={resubmit}>Renvoyer</button>}
        {nav}</section>}
    </>}
    <section className="card cb-form"><h2>Messages</h2>
      {o.messages.map((m: any, i: number) => <div key={i}><small className="mut">{m.from === 'admin' ? 'Coinvera' : 'Vous'} · {new Date(m.at).toLocaleString('fr-FR')}</small><div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div></div>)}
      <textarea className="in" rows={3} maxLength={2000} aria-label="Votre message" value={text} onChange={x => setText(x.target.value)} />
      <button className="btn" disabled={busy || !text.trim()} onClick={sendText}>Envoyer</button>
    </section>
    <section className="card cb-form"><h2>Suivi</h2>
      {o.paidUnits > 0 && <div>Montant payé : {o.totalEur?.toLocaleString('fr-FR')} € ({money(o.paidUnits)}){o.refundedUnits > 0 && ` · remboursé : ${money(o.refundedUnits)}`}</div>}
      <small className="mut" style={{ overflowWrap: 'anywhere' }}>Dossier {o.id.split('_')[1]?.slice(0, 8).toUpperCase()}</small>
      {o.history.map((h: any, i: number) => <div key={i}><small className="mut">{new Date(h.at).toLocaleString('fr-FR')}</small> {STATUS[h.status]?.[1] ?? h.status}{h.note ? ` : ${h.note}` : ''}</div>)}
      {[...EDITABLE, 'paid'].includes(o.status) && <button className="btn d" disabled={busy} onClick={cancel}>Annuler</button>}
    </section>
  </div>;
}
