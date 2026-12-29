'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api, auth, msg, useData } from '@/lib/client';

import { useConfirm } from '@/components/Confirm';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
const ROLE: Record<string, string> = { '\\Inbox': 'Boîte de réception', '\\Sent': 'Envoyés', '\\Drafts': 'Brouillons', '\\Trash': 'Corbeille', '\\Junk': 'Indésirables', '\\Archive': 'Archives' };
const label = (f: any) => ROLE[f.specialUse] ?? (f.path === 'INBOX' ? 'Boîte de réception' : f.name);
const who = (a: any): string => (!a ? '' : Array.isArray(a) ? a.map(who).join(', ') : typeof a === 'string' ? a : a.name ? `${a.name} <${a.address}>` : a.address);
const list = (s: string) => s.split(/[,;\s]+/).filter(Boolean);
const b64 = (f: File) => new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = ko; r.readAsDataURL(f); });
/** Le HTML reçu est affiché dans un cadre isolé : aucun script, aucun contenu distant. */
const frame = (html: string) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><base target="_blank"><style>body{font:15px system-ui;margin:12px;color:#111;background:#fff;overflow-wrap:anywhere}img{max-width:100%}</style>${html}`;
type Draft = { to: string; cc: string; bcc: string; subject: string; text: string; mode?: 'reply' | 'forward'; uid?: number; folder?: string; files: File[] };
const BLANK: Draft = { to: '', cc: '', bcc: '', subject: '', text: '', files: [] };

function Webmail() {
  const p = useSearchParams(), plan = p.get('plan') ?? '', box = p.get('box') ?? '', root = `/api/hosting/webmail?plan=${encodeURIComponent(plan)}&box=${encodeURIComponent(box)}`;
  const confirm = useConfirm();
  const home = useData(root);
  const [folder, setFolder] = useState('INBOX'), [page, setPage] = useState(1), [q, setQ] = useState(''), [find, setFind] = useState(''), [uid, setUid] = useState(0), [draft, setDraft] = useState<Draft | null>(null), [k, setK] = useState(0), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const l = useData(`${root}&folder=${encodeURIComponent(folder)}&page=${page}&q=${encodeURIComponent(find)}&k=${k}`);
  const m = useData(uid ? `${root}&folder=${encodeURIComponent(folder)}&uid=${uid}` : `${root}&k=${k}`);
  const folders: any[] = home.data?.folders ?? [], special = (s: string) => folders.find(f => f.specialUse === s)?.path;
  const post = async (body: any) => { setE(''); setOk(''); try { await api('/api/hosting/webmail', { method: 'POST', body: JSON.stringify({ plan, box, folder, ...body }) }); return true; } catch (x) { setE(msg(x)); return false; } };
  const openMsg = (x: any) => { setUid(x.uid); setDraft(null); if (x.unseen) post({ action: 'seen', uid: x.uid }).then(() => setK(n => n + 1)); };
  const done = (text: string) => { setOk(text); setUid(0); setK(n => n + 1); };
  const move = async (target?: string) => { if (target && (await post({ action: 'move', uid, target }))) done('Message déplacé.'); };
  const del = async () => { const trash = special('\\Trash'); if (trash && folder !== trash) return move(trash); if (await confirm({ title: 'Supprimer définitivement ?', message: 'Ce message sera effacé.', confirmLabel: 'Supprimer', danger: true }) && (await post({ action: 'delete', uid }))) done('Message supprimé.'); };
  const submit = async (action: 'send' | 'draft') => {
    if (!draft) return; setBusy(true);
    if (draft.files.reduce((s, f) => s + f.size, 0) > 2_800_000) { setE('Les pièces jointes dépassent 2,8 Mo au total.'); setBusy(false); return; }
    const attachments = await Promise.all(draft.files.slice(0, 5).map(async f => ({ filename: f.name, contentType: f.type || 'application/octet-stream', content: await b64(f) })));
    if (await post({ action, to: list(draft.to), cc: list(draft.cc), bcc: list(draft.bcc), subject: draft.subject, text: draft.text, mode: draft.mode, uid: draft.uid, folder: draft.folder ?? folder, attachments })) { setDraft(null); done(action === 'send' ? 'Message envoyé.' : 'Brouillon enregistré.'); }
    setBusy(false);
  };
  const download = async (a: any) => {
    try { const r = await fetch(`${root}&folder=${encodeURIComponent(folder)}&uid=${uid}&attachment=${encodeURIComponent(a.id)}`, { headers: { Authorization: `Bearer ${await auth.currentUser?.getIdToken()}` } });
      if (!r.ok) throw new Error('hosting_unavailable'); const url = URL.createObjectURL(await r.blob()), link = document.createElement('a'); link.href = url; link.download = a.filename || 'piece-jointe'; link.click(); URL.revokeObjectURL(url); } catch (x) { setE(msg(x)); }
  };
  if (!plan || !box) return <div className="stack"><PageHead title="Webmail" /><section className="card"><Empty title="Choisissez une adresse"><Link className="btn" href="/dashboard/emails-pro">Mes adresses</Link></Empty></section></div>;
  const view = uid && m.data?.message ? m.data : null, msgv = view?.message;
  const reply = (all: boolean) => { const from = msgv.from?.address ?? '', others = all ? [...(msgv.to ?? []), ...(msgv.cc ?? [])].map((a: any) => a.address).filter((a: string) => a !== home.data?.address && a !== from) : []; setDraft({ ...BLANK, to: from, cc: others.join(', '), subject: /^re:/i.test(msgv.subject) ? msgv.subject : `Re: ${msgv.subject}`, mode: 'reply', uid, folder }); };
  const inp = (key: keyof Draft, name: string) => <div><label>{name}</label><input className="in" value={draft![key] as string} onChange={x => setDraft({ ...draft!, [key]: x.target.value })} /></div>;
  return <div className="stack"><PageHead title="Webmail" sub={home.data?.address ?? ''} />
    <Err m={e || home.error || l.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn p" onClick={() => { setDraft(BLANK); setUid(0); }}>Écrire</button>
      <select className="in" style={{ width: 'auto', flex: 1, minWidth: 160 }} aria-label="Dossier" value={folder} onChange={x => { setFolder(x.target.value); setPage(1); setUid(0); }}>
        {!folders.length && <option value="INBOX">Boîte de réception</option>}{folders.map(f => <option key={f.path} value={f.path}>{label(f)}{f.unreadCount ? ` (${f.unreadCount})` : ''}</option>)}</select></div>
    {draft && <section className="card cb-form"><h2>{draft.mode === 'reply' ? 'Répondre' : draft.mode === 'forward' ? 'Transférer' : 'Nouveau message'}</h2>
      {inp('to', 'À')}{inp('cc', 'Cc')}{inp('bcc', 'Cci')}{inp('subject', 'Objet')}
      <div><label>Message</label><textarea className="in" rows={8} value={draft.text} onChange={x => setDraft({ ...draft, text: x.target.value })} /></div>
      <input type="file" multiple aria-label="Pièces jointes" onChange={x => setDraft({ ...draft, files: Array.from(x.target.files ?? []) })} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn p" disabled={busy || !list(draft.to).length} onClick={() => submit('send')}>{busy ? 'Envoi…' : 'Envoyer'}</button><button className="btn" disabled={busy} onClick={() => submit('draft')}>Brouillon</button><button className="btn" onClick={() => setDraft(null)}>Annuler</button></div>
    </section>}
    {view && !draft && <section className="card cb-form">
      <button className="btn sm" onClick={() => setUid(0)}>Retour</button>
      <h2 style={{ overflowWrap: 'anywhere' }}>{msgv.subject || 'Sans objet'}</h2>
      <p className="mut" style={{ margin: 0, overflowWrap: 'anywhere' }}>De {who(msgv.from)}<br />À {who(msgv.to)}{msgv.cc?.length ? <><br />Cc {who(msgv.cc)}</> : null}<br />{new Date(msgv.date).toLocaleString('fr-FR')}</p>
      {view.html ? <iframe title="Message" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={frame(view.html)} style={{ width: '100%', height: '55vh', border: '1px solid var(--line)', borderRadius: 10, background: '#fff' }} /> : <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{view.text}</p>}
      {(msgv.attachments ?? []).map((a: any) => <button key={a.id} className="btn sm" onClick={() => download(a)}>{a.filename || 'Pièce jointe'} ({Math.ceil((a.sizeBytes ?? 0) / 1024)} Ko)</button>)}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn sm p" onClick={() => reply(false)}>Répondre</button><button className="btn sm" onClick={() => reply(true)}>Répondre à tous</button>
        <button className="btn sm" onClick={() => setDraft({ ...BLANK, subject: `Tr: ${msgv.subject}`, mode: 'forward', uid, folder })}>Transférer</button>
        {special('\\Archive') && <button className="btn sm" onClick={() => move(special('\\Archive'))}>Archiver</button>}
        {special('\\Junk') && <button className="btn sm" onClick={() => move(special('\\Junk'))}>Indésirable</button>}
        <button className="btn sm" onClick={async () => { if (await post({ action: 'unseen', uid })) done('Marqué comme non lu.'); }}>Non lu</button>
        <button className="btn sm" onClick={() => { setFind((msgv.subject ?? '').replace(/^((re|tr|fwd?)\s*:\s*)+/i, '')); setQ(''); setUid(0); setPage(1); }}>Conversation</button>
        <button className="btn sm d" onClick={del}>Supprimer</button></div>
    </section>}
    {!uid && !draft && <section className="card cb-form">
      <div style={{ display: 'flex', gap: 8 }}><input className="in" aria-label="Rechercher" placeholder="Rechercher" value={q} onChange={x => setQ(x.target.value)} onKeyDown={x => x.key === 'Enter' && (setFind(q), setPage(1))} /><button className="btn" onClick={() => { setFind(q); setPage(1); }}>Chercher</button></div>
      {find && <p className="mut" style={{ margin: 0 }}>Résultats pour « {find} » <button className="btn sm" onClick={() => { setFind(''); setQ(''); }}>Effacer</button></p>}
      {l.data && !l.data.messages.length && <Empty title="Aucun message" />}
      {l.data?.messages.map((x: any) => <button key={x.uid} onClick={() => openMsg(x)} style={{ textAlign: 'left', background: 'none', border: 0, borderTop: '1px solid var(--line)', padding: '10px 0', cursor: 'pointer', color: 'inherit', font: 'inherit', fontWeight: x.unseen ? 700 : 400, minWidth: 0, overflowWrap: 'anywhere' }}>
        {who(folder === special('\\Sent') ? x.to : x.from)}<br />{x.subject || 'Sans objet'}<br /><small className="mut">{new Date(x.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{x.attachments?.length ? ' · pièce jointe' : ''}</small></button>)}
      {(l.data?.pages ?? 1) > 1 && <div className="pager"><span>Page {page}/{l.data.pages}</span><span style={{ display: 'flex', gap: 6 }}><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button><button className="btn sm" disabled={page >= l.data.pages} onClick={() => setPage(page + 1)}>Suivant</button></span></div>}
    </section>}
  </div>;
}
export default function Page() { return <Suspense><Webmail /></Suspense>; }
