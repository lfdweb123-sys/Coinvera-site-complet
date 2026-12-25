'use client';
import { useMemo, useState } from 'react';
import { Eye, Search, Send } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
// Envoi d'e-mails aux utilisateurs : tout le monde, certains comptes, ou un aperçu envoyé à soi-même. Rien n'est enregistré (ni texte, ni destinataires).
export default function AdminMail() {
  const confirm = useConfirm();
  const { data, loading } = useData('/api/admin/list?c=merchants'), all: any[] = (data?.items ?? []).filter((m: any) => m.email);
  const [raw, setRaw] = useState(''), [mode, setMode] = useState<'all' | 'some' | 'custom'>('some'), [sel, setSel] = useState<Set<string>>(new Set()), [q, setQ] = useState(''), [onlyActive, setOnlyActive] = useState(false);
  const [f, setF] = useState({ subject: '', title: '', message: '', buttonLabel: 'Ouvrir mon compte', buttonUrl: 'https://www.coinvera.me/dashboard' }), [e, setE] = useState(''), [busy, setBusy] = useState(false), [html, setHtml] = useState(''), [res, setRes] = useState<any>(null);
  const shown = useMemo(() => all.filter(m => (m.email + (m.fullName ?? '') + (m.company ?? '')).toLowerCase().includes(q.toLowerCase())), [all, q]);
  const emails = [...new Set(raw.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))], badEmails = emails.filter(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  const count = mode === 'custom' ? (badEmails.length ? 0 : emails.length) : mode === 'all' ? all.filter(m => !onlyActive || m.status === 'active').length : [...sel].filter(id => all.some(m => m.id === id && (!onlyActive || m.status === 'active'))).length;
  const body = (extra: object = {}) => JSON.stringify({ mode, ...(mode === 'some' ? { ids: [...sel] } : {}), ...(mode === 'custom' ? { emails } : {}), onlyActive, ...f, buttonLabel: f.buttonLabel || undefined, buttonUrl: f.buttonUrl || undefined, ...extra });
  const ready = f.subject.trim().length >= 2 && f.title.trim().length >= 2 && f.message.trim().length >= 2 && count > 0;
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const preview = async () => { setE(''); try { setHtml((await api('/api/admin/mail', { method: 'POST', body: body({ preview: true }) })).html); } catch (x) { setE(msg(x)); } };
  const send = async () => {
    const who = mode === 'all' ? `TOUS les utilisateurs (${count})` : `${count} utilisateur${count > 1 ? 's' : ''}`;
    if (!(await confirm({ title: 'Envoyer cet e-mail ?', message: `Destinataires : ${who}. L’envoi est définitif.`, confirmLabel: 'Envoyer' }))) return;
    setE(''); setRes(null); setBusy(true); try { setRes(await api('/api/admin/mail', { method: 'POST', body: body() })); } catch (x) { setE(msg(x)); } setBusy(false);
  };
  const set = (k: keyof typeof f) => (x: any) => setF({ ...f, [k]: x.target.value });
  return <div className="stack"><PageHead title="Envoyer un e-mail" sub="Écrivez à un, plusieurs ou tous vos utilisateurs. Aucun e-mail ni destinataire n’est enregistré." />
    <section className="card cb-form" aria-labelledby="m1"><h2 id="m1">Destinataires</h2>
      <div className="chips" role="radiogroup" aria-label="Destinataires">{([['some', 'Certains utilisateurs'], ['all', 'Tout le monde'], ['custom', 'Adresses e-mail à saisir']] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className={'chip' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{l}</button>)}</div>
      {mode !== 'custom' && <label className="cb-ok"><input type="checkbox" checked={onlyActive} onChange={x => setOnlyActive(x.target.checked)} /><span>Comptes actifs uniquement (exclut les comptes suspendus)</span></label>}
      {mode === 'some' && <><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}><div style={{ position: 'relative', flex: '1 1 240px' }}><Search size={16} style={{ position: 'absolute', left: 11, top: 13, color: 'var(--mut)' }} aria-hidden /><input className="in" style={{ paddingLeft: 34 }} placeholder="Rechercher un nom, une entreprise, un e-mail" aria-label="Rechercher un utilisateur" value={q} onChange={x => setQ(x.target.value)} /></div>
        <button type="button" className="btn" onClick={() => setSel(s => new Set([...s, ...shown.map(m => m.id)]))}>Tout sélectionner{q ? ' (résultats)' : ''}</button><button type="button" className="btn" onClick={() => setSel(new Set())}>Tout désélectionner</button></div>
        <div className="mail-list" role="group" aria-label="Utilisateurs">{loading ? <p className="mut">Chargement…</p> : !shown.length ? <p className="mut">Aucun utilisateur.</p> : shown.map(m => <label key={m.id} className="mail-row"><input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} /><span><b>{m.fullName || m.email}</b><small className="mut">{m.email}{m.company ? ` · ${m.company}` : ''}{m.status && m.status !== 'active' ? ' · suspendu' : ''}</small></span></label>)}</div></>}
      {mode === 'custom' && <div><label htmlFor="mc">Adresses e-mail</label><textarea id="mc" className="in" rows={4} value={raw} onChange={x => setRaw(x.target.value)} placeholder="une@adresse.com, autre@adresse.com" /><small className="mut">Séparées par une virgule, un espace ou un retour à la ligne (200 au plus). Ces personnes n’ont pas besoin d’avoir un compte.</small>{badEmails.length > 0 && <p className="err" role="alert" style={{ margin: '6px 0 0' }}>Adresse invalide : {badEmails.slice(0, 3).join(', ')}</p>}</div>}
      <p className="mut" style={{ margin: 0 }} role="status"><b>{count}</b> destinataire{count > 1 ? 's' : ''} {mode === 'all' && !loading ? `sur ${all.length} comptes` : ''}</p></section>
    <section className="card cb-form" aria-labelledby="m2"><h2 id="m2">Message</h2>
      <div><label htmlFor="ms">Objet de l’e-mail</label><input id="ms" className="in" maxLength={150} value={f.subject} onChange={set('subject')} placeholder="Ce qui apparaît dans la boîte de réception" /></div>
      <div><label htmlFor="mt">Titre dans le message</label><input id="mt" className="in" maxLength={150} value={f.title} onChange={set('title')} /></div>
      <div><label htmlFor="mm">Texte</label><textarea id="mm" className="in" rows={9} maxLength={10000} value={f.message} onChange={set('message')} placeholder={'Laissez une ligne vide entre deux paragraphes.\n« Bonjour {nom} » est ajouté automatiquement en haut.'} /><small className="mut">Le message commence par « Bonjour » suivi du nom de chaque destinataire. Texte simple.</small></div>
      <div className="cb-grid" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}><div><label htmlFor="bl">Texte du bouton (facultatif : videz les deux champs pour l’enlever)</label><input id="bl" className="in" maxLength={40} value={f.buttonLabel} onChange={set('buttonLabel')} /></div><div><label htmlFor="bu">Lien du bouton (https://…)</label><input id="bu" className="in" inputMode="url" value={f.buttonUrl} onChange={set('buttonUrl')} placeholder="https://www.coinvera.me/…" /></div></div>
      <Err m={e} />{res && <p className={res.failed?.length ? 'err' : 'okm'} role="status">{res.sent} e-mail{res.sent > 1 ? 's' : ''} envoyé{res.sent > 1 ? 's' : ''} sur {res.total}.{res.failed?.length ? ` Échec pour : ${res.failed.slice(0, 20).join(', ')}${res.failed.length > 20 ? '…' : ''}` : ''}</p>}
      <div className="btns" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button className="btn" disabled={!f.title.trim() || !f.message.trim()} onClick={preview}><Eye size={16} aria-hidden /> Aperçu</button><button className="btn p" disabled={!ready || busy} onClick={send}><Send size={16} aria-hidden /> {busy ? 'Envoi en cours…' : 'Envoyer'}</button></div>
      {busy && <p className="mut" role="status" style={{ margin: 0 }}>Envoi en cours, ne fermez pas cette page.</p>}</section>
    {html && <section className="card" aria-label="Aperçu de l’e-mail"><h2 style={{ marginTop: 0 }}>Aperçu</h2><iframe title="Aperçu de l’e-mail" sandbox="" srcDoc={html.split('%%NAME%%').join('Prénom Nom')} style={{ width: '100%', height: 680, border: '1px solid var(--line)', borderRadius: 12, background: '#eef1f7' }} /></section>}</div>;
}
