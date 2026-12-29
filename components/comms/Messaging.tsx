'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { Whatsapp } from '@/components/comms/Whatsapp';
import { Rates } from '@/components/comms/Rates';
import { useConfirm } from '@/components/Confirm';
import { Empty, PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { Send, CheckCheck, XCircle, Inbox } from 'lucide-react';
export const money = (units: number) => `${(units / 1e6).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} $`;
export const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e12)}`);
const STATUS: Record<string, [string, string]> = { sending: ['info', 'Envoi'], review: ['warn', 'Vérification'], scheduled: ['info', 'Programmé'], canceled: ['info', 'Annulé'], queued: ['info', 'En file'], sent: ['info', 'Envoyé'], delivered: ['ok', 'Livré'], read: ['ok', 'Lu'], undelivered: ['bad', 'Non livré'], failed: ['bad', 'Échoué'], received: ['ok', 'Reçu'] };
export const State = ({ s }: { s: string }) => { const [c, t] = STATUS[s] ?? ['info', s]; return <span className={'badge ' + c}>{t}</span>; };
const when = (ms: number) => new Date(ms).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const split = (s: string) => s.split(/[\n,;]+/).map(x => x.replace(/[\s().-]/g, '')).filter(Boolean);
type Channel = 'sms' | 'whatsapp';

/** Les photos sont réduites pour tenir dans la limite d'un envoi. */
async function shrinkMedia(file: File): Promise<File> {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size < 600_000) return file;
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>(r => cv.toBlob(r, 'image/jpeg', 0.8));
  return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
}
/** Formulaire d'envoi : prix calculé avant envoi, confirmation, identifiant de demande pour ne jamais envoyer deux fois. */
export function Composer({ channel, numbers, defaultSender, templates, to0, onSent }: { channel: Channel; numbers: any[]; defaultSender: boolean; templates?: any[]; to0?: string; onSent: () => void }) {
  const confirm = useConfirm();
  const [file, setFile] = useState<File | null>(null), [when_, setWhen] = useState(''), [to, setTo] = useState(to0 ?? ''), [body, setBody] = useState(''), [from, setFrom] = useState(''), [tpl, setTpl] = useState(''), [req, setReq] = useState(newId);
  const [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const senders = numbers.filter(n => n.status === 'active' && (channel === 'sms' ? n.sms : n.whatsapp)), list = split(to);
  const sender = from || (channel === 'sms' && defaultSender ? '' : senders[0]?.number ?? '');
  const change = () => { setE(''); setOk(''); setReq(newId()); };
  const send = async () => {
    setE(''); setOk(''); setBusy(true);
    try {
      let mediaUrl: string | undefined;
      if (file && !tpl) { const f = new FormData(); f.set('file', await shrinkMedia(file)); mediaUrl = (await api('/api/comms/media', { method: 'POST', body: f })).url; }
      const sendAt = channel === 'sms' && when_ ? new Date(when_).getTime() : undefined;
      const payload = { channel, to: list, body, from: sender || undefined, templateId: tpl || undefined, mediaUrl, sendAt };
      const q = await api('/api/comms/messages', { method: 'POST', body: JSON.stringify({ action: 'quote', ...payload }) });
      if (!q.count) { setE(msg({ message: q.errors[0]?.error })); setBusy(false); return; }
      const skipped = q.errors.length ? ` ${q.errors.length} destinataire(s) ignoré(s).` : '';
      if (await confirm({ title: 'Confirmer l’envoi ?', message: `${q.count} destinataire(s), coût : ${money(q.totalUnits)}${channel === 'sms' && q.segments > 1 ? ` (${q.segments} SMS par destinataire)` : ''}.${skipped}`, confirmLabel: 'Envoyer' })) {
        const r = await api('/api/comms/messages', { method: 'POST', body: JSON.stringify({ action: 'send', ...payload, requestId: req, maxUnits: q.totalUnits }) });
        const bad = r.results.filter((x: any) => x.status === 'failed').length;
        setOk(`${r.results.length - bad} message(s) transmis${bad ? `, ${bad} échec(s) non facturé(s)` : ''}.`); setBody(''); setFile(null); setWhen(''); setReq(newId()); onSent();
      }
    } catch (x: any) { setE(msg(x)); if (x?.status && x.status < 500) setReq(newId()); }
    setBusy(false);
  };
  return <section className="card cb-form" aria-labelledby="cm-new"><h2 id="cm-new">Nouveau message</h2>
    <div><label htmlFor="cm-to">Destinataires (format international, un par ligne)</label><textarea id="cm-to" className="in" rows={2} inputMode="tel" placeholder="+22990000000" value={to} onChange={x => { setTo(x.target.value); change(); }} /></div>
    <div><label htmlFor="cm-from">Expéditeur</label><select id="cm-from" className="in" value={sender} onChange={x => { setFrom(x.target.value); change(); }}>
      {channel === 'sms' && defaultSender && <option value="">Automatique</option>}{senders.map(n => <option key={n.id} value={n.number}>{n.number}</option>)}
      {!senders.length && !(channel === 'sms' && defaultSender) && <option value="">Aucun numéro</option>}</select></div>
    {channel === 'whatsapp' && <div><label htmlFor="cm-tpl">Modèle</label><select id="cm-tpl" className="in" value={tpl} onChange={x => { setTpl(x.target.value); change(); }}><option value="">Message libre (dans les 24 h après un message du contact)</option>{(templates ?? []).filter(t => t.status === 'approved').map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
    {!tpl && <div><label htmlFor="cm-body">Message</label><textarea id="cm-body" className="in" rows={4} maxLength={1600} value={body} onChange={x => { setBody(x.target.value); change(); }} /><small className="mut">{body.length}/1600 caractères</small></div>}
    {!tpl && <div><label htmlFor="cm-file">Joindre une image ou un fichier (facultatif)</label><input id="cm-file" key={req.slice(0, 1) + (file ? 'f' : 'e')} className="in" type="file" accept="image/jpeg,image/png,image/gif,application/pdf,audio/ogg,audio/mpeg,video/mp4,text/vcard" onChange={x => { setFile(x.target.files?.[0] ?? null); change(); }} /></div>}
    {channel === 'sms' && <div><label htmlFor="cm-when">Programmer l’envoi (facultatif)</label><input id="cm-when" className="in" type="datetime-local" value={when_} onChange={x => { setWhen(x.target.value); change(); }} /></div>}
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    <button className="btn p" disabled={busy || !list.length || (!body.trim() && !tpl && !file)} onClick={send}>{busy ? 'Patientez…' : 'Voir le prix et envoyer'}</button>
  </section>;
}

export function History({ channel, dir, reloadKey, onReply }: { channel: Channel; dir?: 'in' | 'out'; reloadKey: number; onReply?: (to: string) => void }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [err, setErr] = useState('');
  const confirm = useConfirm();
  const d = useData(`/api/comms/messages?channel=${channel}${dir ? `&dir=${dir}` : ''}&page=${page}&q=${encodeURIComponent(q)}&k=${reloadKey}`);
  const cancel = async (id: string) => { if (!(await confirm({ title: 'Annuler cet envoi ?', message: 'Le message ne partira pas et son prix sera remboursé.', confirmLabel: 'Annuler', danger: true }))) return; setErr(''); try { await api(`/api/comms/messages?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); d.reload(); } catch (x) { setErr(msg(x)); } };
  const items: any[] = d.data?.items ?? [], s = d.data?.stats, pages = Math.max(1, Math.ceil((d.data?.total ?? 0) / 20));
  return <>
    {s && <div className="mn-stats cb-stats">{dir === 'in' ? <Stat icon={Inbox} label="Messages reçus" value={String(s.received)} /> : <><Stat icon={Send} label="Envoyés" value={String(s.sent)} /><Stat icon={CheckCheck} label="Livrés" value={String(s.delivered)} /><Stat icon={XCircle} label="Échecs" value={String(s.failed)} /></>}</div>}
    <section className="card cb-form" aria-labelledby="cm-h"><h2 id="cm-h">{dir === 'in' ? 'Boîte de réception' : dir === 'out' ? 'Historique' : 'Conversations'}</h2>
      <input className="in" placeholder="Rechercher un numéro ou un texte" aria-label="Rechercher" value={q} onChange={x => { setQ(x.target.value); setPage(1); }} />
      <Err m={err || d.error} />
      {!items.length && !d.loading && <Empty title="Aucun message" />}
      {items.map(m => <article key={m.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{m.dir === 'in' ? 'De ' : 'À '}{m.peer}</b><State s={m.status} /></div>
        <p style={{ margin: '6px 0', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{m.body || (m.attached || m.media ? 'Fichier joint' : 'Modèle')}</p>
        {Array.from({ length: m.media ?? 0 }, (_, i) => <button key={i} className="btn sm" style={{ marginRight: 6 }} onClick={() => downloadFile(`/api/comms/media?id=${m.id}&i=${i}`).catch(x => setErr(msg(x)))}>Fichier {i + 1}</button>)}
        <small className="mut">{m.status === 'scheduled' && m.sendAt ? `Prévu le ${when(m.sendAt)} · ` : ''}{when(m.createdAtMs)}{m.dir === 'in' ? ` · reçu sur ${m.to}` : m.priceUnits ? ` · ${money(m.priceUnits)}` : ''}</small>
        {onReply && m.dir === 'in' && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => onReply(m.peer)}>Répondre</button>}
        {m.status === 'scheduled' && <button className="btn sm d" style={{ marginLeft: 8 }} onClick={() => cancel(m.id)}>Annuler</button>}
      </article>)}
      {pages > 1 && <div className="pager"><span>Page {page}/{pages}</span><span style={{ display: 'flex', gap: 6 }}><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button><button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivant</button></span></div>}
    </section></>;
}

export function Contacts() {
  const d = useData('/api/comms/contacts'), [text, setText] = useState(''), [optIn, setOptIn] = useState(false), [e, setE] = useState(''), [ok, setOk] = useState('');
  const items: any[] = d.data?.items ?? [];
  const parsed = useMemo(() => text.split('\n').map(l => l.split(/[;,\t]/).map(x => x.trim()).filter(Boolean)).filter(p => p.length).map(p => { const i = p.findIndex(x => /^\+?[\d\s().-]{6,}$/.test(x)); return i < 0 ? null : { phone: p[i], name: p.filter((_, k) => k !== i).join(' ').slice(0, 80) }; }).filter(Boolean), [text]);
  const add = async () => { setE(''); setOk(''); try { const r = await api('/api/comms/contacts', { method: 'POST', body: JSON.stringify({ contacts: parsed.slice(0, 500), optIn }) }); setOk(`${r.added} contact(s) enregistré(s)${r.ignored ? `, ${r.ignored} ignoré(s)` : ''}.`); setText(''); d.reload(); } catch (x) { setE(msg(x)); } };
  const del = async (phone: string) => { try { await api(`/api/comms/contacts?phone=${encodeURIComponent(phone)}`, { method: 'DELETE' }); d.reload(); } catch (x) { setE(msg(x)); } };
  return <section className="card cb-form" aria-labelledby="cm-c"><h2 id="cm-c">Contacts</h2>
    <div><label htmlFor="cm-imp">Ajouter ou importer (une ligne par contact : nom ; numéro)</label><textarea id="cm-imp" className="in" rows={3} value={text} onChange={x => setText(x.target.value)} placeholder="Awa ; +22990000000" /></div>
    <input type="file" accept=".csv,.txt,text/csv,text/plain" aria-label="Importer un fichier CSV" onChange={async x => { const f = x.target.files?.[0]; if (f && f.size < 200_000) setText(await f.text()); }} />
    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={optIn} onChange={x => setOptIn(x.target.checked)} /> <span>Ces personnes ont accepté de recevoir mes messages.</span></label>
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <button className="btn" disabled={!parsed.length} onClick={add}>Enregistrer</button>
    {items.slice(0, 200).map(c => <div key={c.phone} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <span>{c.name || c.phone}<br /><small className="mut">{c.phone} · {c.optOut ? 'désinscrit' : c.optIn ? 'accord donné' : 'sans accord'}</small></span><button className="btn sm" onClick={() => del(c.phone)}>Retirer</button></div>)}
  </section>;
}

export function Templates() {
  const d = useData('/api/comms/templates'), [f, setF] = useState({ name: '', language: 'fr', category: 'UTILITY', body: '' }), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const items: any[] = d.data?.items ?? [], set = (k: string) => (x: any) => setF({ ...f, [k]: x.target.value });
  const T: Record<string, string> = { approved: 'Approuvé', pending: 'En attente', rejected: 'Refusé' };
  const add = async () => { setE(''); setOk(''); setBusy(true); try { await api('/api/comms/templates', { method: 'POST', body: JSON.stringify(f) }); setOk('Modèle envoyé pour approbation.'); setF({ ...f, name: '', body: '' }); d.reload(); } catch (x) { setE(msg(x)); } setBusy(false); };
  return <section className="card cb-form" aria-labelledby="cm-t"><h2 id="cm-t">Modèles</h2>
    <div className="cb-grid"><div><label htmlFor="tn">Nom (minuscules et _)</label><input id="tn" className="in" value={f.name} onChange={set('name')} /></div>
      <div><label htmlFor="tl">Langue</label><select id="tl" className="in" value={f.language} onChange={set('language')}><option value="fr">Français</option><option value="en">Anglais</option><option value="es">Espagnol</option><option value="pt">Portugais</option></select></div>
      <div><label htmlFor="tc">Catégorie</label><select id="tc" className="in" value={f.category} onChange={set('category')}><option value="UTILITY">Utilitaire</option><option value="MARKETING">Marketing</option></select></div></div>
    <div><label htmlFor="tb">Texte</label><textarea id="tb" className="in" rows={3} maxLength={1024} value={f.body} onChange={set('body')} /></div>
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <button className="btn" disabled={busy || !f.name || f.body.trim().length < 5} onClick={add}>Soumettre</button>
    {items.map(t => <div key={t.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><b>{t.name}</b> · {T[t.status] ?? t.status}<p className="mut" style={{ margin: '4px 0' }}>{t.body}</p>{t.reason && <small className="err">{t.reason}</small>}</div>)}
  </section>;
}

export function MessagingPage({ view }: { view: 'send' | 'inbox' | 'whatsapp' }) {
  const d = useData('/api/comms/overview'), [k, setK] = useState(0), [reply, setReply] = useState('');
  const channel: Channel = view === 'whatsapp' ? 'whatsapp' : 'sms';
  const title = view === 'send' ? 'SMS sortants' : view === 'inbox' ? 'SMS entrants' : 'Messagerie WhatsApp';
  const sub = view === 'send' ? 'Envoyez des SMS et suivez leur livraison.' : view === 'inbox' ? 'Les SMS reçus sur vos numéros.' : 'Échangez avec vos contacts sur WhatsApp.';
  const on = channel === 'sms' ? d.data?.sms : d.data?.whatsapp;
  const tpl = useData('/api/comms/templates');
  if (d.error && !d.data) return <><PageHead title={title} /><p className="err" role="alert">{d.error}</p></>;
  return <div className="stack"><PageHead title={title} sub={sub} />
    {view === 'whatsapp' && <Whatsapp onChange={d.reload} />}
    {d.data && !on && <section className="card"><Empty title="Bientôt disponible" hint="Ce service n’est pas encore ouvert." /></section>}
    {on && <>
      {view === 'inbox' && !d.data.numbers.some((n: any) => n.status === 'active' && n.inbound) && <section className="card"><Empty title="Aucun numéro de réception"><Link className="btn" href="/dashboard/numeros-dedies">Choisir un numéro</Link></Empty></section>}
      {(view !== 'inbox' || reply) && <Composer key={reply} channel={channel} numbers={d.data.numbers} defaultSender={d.data.defaultSender} templates={tpl.data?.items} to0={reply} onSent={() => setK(k + 1)} />}
      <History channel={channel} dir={view === 'send' ? 'out' : view === 'inbox' ? 'in' : undefined} reloadKey={k} onReply={to => { setReply(to); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      {view === 'send' && <Contacts />}
      {view === 'whatsapp' && <><Contacts /><Templates /></>}
      {view !== 'inbox' && <Rates channel={channel} />}
      {view !== 'whatsapp' && <p className="mut">Pour automatiser : <Link href="/dashboard/api">vos clés API</Link> et vos <Link href="/dashboard/webhooks">webhooks</Link> (événements <code>sms.status</code> et <code>sms.received</code>).</p>}
    </>}
  </div>;
}
