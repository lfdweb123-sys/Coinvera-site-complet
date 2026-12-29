'use client';
// Justificatifs d'un numéro : adresse, identité et pièces, envoyées pour vérification. Les champs viennent des règles du pays.
import { useEffect, useState } from 'react';
import { api, msg } from '@/lib/client';
import { Err } from '@/components/Wizard';
import { newId } from '@/components/comms/Messaging';

const names = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
const MAX = 4 * 1024 * 1024;
/** Les photos de téléphone dépassent souvent la limite : on les réduit avant l'envoi. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 1_500_000) return file;
  const img = await createImageBitmap(file), k = Math.min(1, 2200 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/jpeg', 0.85));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
}

type Props = { country: string; type: string; countries: string[]; onReady: (dossierId: string) => void; onClose: () => void };
export function Dossier({ country, type, countries, onReady, onClose }: Props) {
  const [rules, setRules] = useState<any[] | null>(null), [dossier, setDossier] = useState<any>(null), [who, setWho] = useState<'individual' | 'business'>('individual');
  const [addr, setAddr] = useState({ name: '', street: '', city: '', region: '', postalCode: '', country }), [attrs, setAttrs] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<Record<string, { type: string; values: Record<string, string>; file: File | null }>>({});
  const [e, setE] = useState(''), [busy, setBusy] = useState(false), [req] = useState(newId);
  useEffect(() => {
    api(`/api/comms/compliance?country=${country}&type=${type}`).then(r => {
      setRules(r.regulations);
      const usable = r.dossiers.find((d: any) => d.status === 'approved' || d.status === 'pending');
      if (usable) return onReady(usable.id);
      const draft = r.dossiers.find((d: any) => d.status === 'draft');
      if (draft) { setDossier(draft); setWho(draft.endUserType); }
      else if (r.regulations.length && !r.regulations.some((x: any) => x.endUserType === 'individual')) setWho('business');
    }).catch(x => { setRules([]); setE(msg(x)); });
  }, [country, type]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rule = rules?.find(r => r.endUserType === who);
  const run = async (f: () => Promise<void>) => { setE(''); setBusy(true); try { await f(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const create = () => run(async () => {
    const d = await api('/api/comms/compliance', { method: 'POST', body: JSON.stringify({ action: 'create', requestId: req, country, type, endUserType: who, address: addr, attributes: attrs }) });
    if (d.status === 'approved') onReady(d.id); else setDossier(d);
  });
  const send = () => run(async () => {
    for (const doc of rule?.documents ?? []) {
      const v = docs[doc.key]; if (!v) continue;   // déjà envoyée lors d'un essai précédent
      const f = new FormData(); f.set('id', dossier.id); f.set('key', doc.key); f.set('type', v.type || doc.options[0].type); f.set('values', JSON.stringify(v.values));
      if (v.file) { const file = await shrink(v.file); if (file.size > MAX) throw new Error('invalid_file'); f.set('file', file, file.name); }
      setDossier(await api('/api/comms/compliance', { method: 'POST', body: f }));
    }
    const d = await api('/api/comms/compliance', { method: 'POST', body: JSON.stringify({ action: 'submit', id: dossier.id }) });
    setDossier(d); setDocs({}); if (d.status === 'pending' || d.status === 'approved') onReady(d.id);
  });
  const sent = new Set((dossier?.documents ?? []).map((d: any) => d.key));
  const complete = !!rule && rule.documents.every((d: any) => sent.has(d.key) || docs[d.key]?.file || (docs[d.key] && Object.values(docs[d.key].values).some(Boolean)));
  const input = (id: string, label: string, value: string, set: (v: string) => void, help = '') =>
    <div key={id}><label htmlFor={id}>{label}</label><input id={id} className="in" type={/date|birth/i.test(id) ? 'date' : /email/i.test(id) ? 'email' : 'text'} value={value} maxLength={300} onChange={x => set(x.target.value)} />{help && <small className="mut">{help}</small>}</div>;
  if (!rules) return <section className="card"><p className="mut">Lecture des règles du pays…</p></section>;
  return <section className="card cb-form" aria-labelledby="d1">
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><h2 id="d1">Justificatifs pour {names?.of(country) ?? country}</h2><button className="btn sm" onClick={onClose}>Fermer</button></div>
    <Err m={e} />
    {!dossier && <>
      {rules.length > 1 && <div><label htmlFor="dw">Titulaire</label><select id="dw" className="in" value={who} onChange={x => { setWho(x.target.value as 'individual'); setAttrs({}); }}>{rules.map(r => <option key={r.endUserType} value={r.endUserType}>{r.endUserType === 'business' ? 'Entreprise' : 'Particulier'}</option>)}</select></div>}
      {!!rule?.endUser.fields.length && <div className="cb-grid">{rule.endUser.fields.map((f: any) => input(f.key, f.label, attrs[f.key] ?? '', v => setAttrs(a => ({ ...a, [f.key]: v })), f.help))}</div>}
      <h3>Adresse</h3>
      <div className="cb-grid">
        {input('an', 'Nom du titulaire', addr.name, v => setAddr(a => ({ ...a, name: v })))}
        {input('as', 'Rue et numéro', addr.street, v => setAddr(a => ({ ...a, street: v })))}
        {input('av', 'Ville', addr.city, v => setAddr(a => ({ ...a, city: v })))}
        {input('ar', 'Région ou département', addr.region, v => setAddr(a => ({ ...a, region: v })))}
        {input('ap', 'Code postal', addr.postalCode, v => setAddr(a => ({ ...a, postalCode: v })))}
        <div><label htmlFor="ac">Pays de l’adresse</label><select id="ac" className="in" value={addr.country} onChange={x => setAddr(a => ({ ...a, country: x.target.value }))}>{[...new Set([country, ...countries])].map(c => <option key={c} value={c}>{names?.of(c) ?? c}</option>)}</select></div>
      </div>
      <button className="btn p" disabled={busy} onClick={create}>{busy ? 'Envoi…' : 'Continuer'}</button></>}
    {dossier && <>
      {!!dossier.failures?.length && <div role="alert"><b>À corriger :</b><ul>{dossier.failures.map((f: string) => <li key={f}>{f}</li>)}</ul></div>}
      {rule?.documents.map((d: any) => {
        const v = docs[d.key] ?? { type: d.options[0]?.type ?? '', values: {}, file: null };
        const opt = d.options.find((o: any) => o.type === v.type) ?? d.options[0];
        const put = (p: Partial<typeof v>) => setDocs(x => ({ ...x, [d.key]: { ...v, ...p } }));
        return <fieldset key={d.key} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12 }}><legend><b>{d.name}</b>{sent.has(d.key) ? ' (envoyée)' : ''}</legend>
          {d.description && <p className="mut">{d.description}</p>}
          {d.options.length > 1 && <><label htmlFor={d.key + 't'}>Type de pièce</label><select id={d.key + 't'} className="in" value={v.type} onChange={x => put({ type: x.target.value, values: {} })}>{d.options.map((o: any) => <option key={o.type} value={o.type}>{o.name}</option>)}</select></>}
          {opt?.fields.map((f: any) => input(f.key, f.label, v.values[f.key] ?? '', val => put({ values: { ...v.values, [f.key]: val } }), f.help))}
          <label htmlFor={d.key + 'f'}>Photo ou PDF</label><input id={d.key + 'f'} className="in" type="file" accept="image/jpeg,image/png,application/pdf" onChange={x => put({ file: x.target.files?.[0] ?? null })} />
        </fieldset>;
      })}
      <button className="btn p" disabled={busy || !complete} onClick={send}>{busy ? 'Envoi…' : 'Envoyer'}</button></>}
    <p className="mut"><small>Vos fichiers sont transmis pour vérification et ne sont pas conservés par Coinvera. La vérification peut prendre quelques jours.</small></p>
  </section>;
}
