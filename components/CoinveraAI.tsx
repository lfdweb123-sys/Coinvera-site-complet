'use client';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Check, Clock, Copy, Heart, Pencil, RotateCcw, Maximize2, Minimize2, MessageSquarePlus, Square, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import AiAvatar from '@/components/AiAvatar';
import { api, auth, msg } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { dropExchange, nthFromEnd } from '@/lib/ai/history';
type M = { r: 'u' | 'a'; t: string; at?: number; like?: boolean; x?: boolean };   // x : jamais enregistré (envoi échoué)
type H = { id: string; title: string; updatedAt: number };
const SUGGEST = ['Comment créer une carte virtuelle ?', 'Quels sont les frais de retrait ?', 'Comment connecter mon site avec l’API ?', 'Comment activer la double authentification ?'];
const SUGGEST_V = ['Quels sont les frais et les tarifs ?', 'Faut-il une vérification d’identité ?', 'Quels pays sont couverts ?', 'Comment fonctionne le plugin WooCommerce ?'];
const SIZE_KEY = 'cv_ai_size', VH_KEY = 'cv_ai_vh';
// Historique du visiteur : gardé uniquement dans son navigateur (20 conversations au plus), jamais envoyé ni enregistré sur nos serveurs.
type VC = H & { messages: M[] };
const vRead = (): VC[] => { try { const x = JSON.parse(localStorage.getItem(VH_KEY) ?? '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
const vWrite = (l: VC[]) => { try { localStorage.setItem(VH_KEY, JSON.stringify(l.slice(0, 20))); } catch {} };
// Rendu Markdown minimal et sûr (aucun HTML injecté) : gras, code, listes, et liens cliquables : [texte](https://…), [texte](/page), adresses https://…, pages du site (/cartes, /dashboard…) et e-mails.
const ROUTES = 'abonnements|anti-fraude|billetterie|blog|cartes|contact|couverture|dashboard|docs|dons|esim|facturation-electronique|factures|features|forgot-password|helpcenter|login|numeros-virtuels|paiement-en-plusieurs-fois|paiement-livraison|plugins|pricing|privacy|proxnum|refund-policy|register|relances-whatsapp|retours|status|terms|verify-email|woocommerce';
const TOK = new RegExp('(\\*\\*[^*]+\\*\\*|`[^`]+`|\\[[^\\]]+\\]\\((?:https?:\\/\\/|\\/(?!\\/))[^)\\s]+\\)|https?:\\/\\/[^\\s<>()\\[\\]`]+|(?<![\\w/@.:-])\\/(?:' + ROUTES + ')(?:\\/[A-Za-z0-9\\-_.]+)*(?:[?#][^\\s)]*)?|[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+)', 'g');
const URL_ONLY = new RegExp('^(?:https?:\\/\\/\\S+|\\/(?:' + ROUTES + ')(?:\\/[A-Za-z0-9\\-_.]+)*(?:[?#]\\S*)?|[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+)$');
function A({ href, children, onNav, code }: { href: string; children: React.ReactNode; onNav?: () => void; code?: boolean }) {
  const cls = code ? 'ai-lk code' : 'ai-lk';
  if (href.startsWith('/')) return <Link href={href} className={cls} onClick={onNav}>{children}</Link>;
  if (/^[\w.+-]+@/.test(href)) return <a className={cls} href={'mailto:' + href}>{children}</a>;
  return <a className={cls} href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
}
function inline(s: string, k: string, onNav?: () => void) {
  return s.split(TOK).map((p, i) => {
    if (!p) return null;
    if (/^\*\*.+\*\*$/.test(p)) return <strong key={k + i}>{p.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(p)) { const c = p.slice(1, -1); return URL_ONLY.test(c) ? <A key={k + i} href={c} onNav={onNav} code>{c}</A> : <code key={k + i}>{c}</code>; }
    const l = p.match(/^\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/))[^)\s]+)\)$/); if (l) return <A key={k + i} href={l[2]} onNav={onNav}>{l[1]}</A>;
    if (URL_ONLY.test(p) || /^https?:\/\//.test(p)) { const m = p.match(/^(.*?)([.,;:!?]+)?$/)!; return <Fragment key={k + i}><A href={m[1]} onNav={onNav}>{m[1]}</A>{m[2]}</Fragment>; }
    return <Fragment key={k + i}>{p}</Fragment>;
  });
}
export function Md({ t, onNav }: { t: string; onNav?: () => void }) {
  const out: React.ReactNode[] = []; let list: { ord: boolean; items: string[] } | null = null;
  const flush = () => { if (list) { const L = list; out.push(L.ord ? <ol key={'o' + out.length}>{L.items.map((x, i) => <li key={i}>{inline(x, 'l' + i, onNav)}</li>)}</ol> : <ul key={'u' + out.length}>{L.items.map((x, i) => <li key={i}>{inline(x, 'l' + i, onNav)}</li>)}</ul>); list = null; } };
  t.split('\n').forEach((line, i) => {
    const b = line.match(/^\s*[-*•]\s+(.*)/), n = line.match(/^\s*\d+[.)]\s+(.*)/);
    if (b || n) { const ord = !!n; if (list && list.ord !== ord) flush(); list = list ?? { ord, items: [] }; list.items.push((b ?? n)![1]); return; }
    flush(); if (line.trim()) out.push(<p key={'p' + i}>{inline(line.replace(/^#{1,4}\s+/, ''), 'p' + i, onNav)}</p>);
  }); flush(); return <>{out}</>;
}
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'À l’instant' : m < 60 ? `Il y a ${m} min` : m < 1440 ? `Il y a ${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('fr-FR'); };
// Heure sous chaque message ; la date est ajoutée quand le message n'est pas d'aujourd'hui.
const heure = (t: number) => { const d = new Date(t), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? h : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + h; };
// Message préparé par l'assistant pour le support ou l'administrateur : jamais envoyé sans clic de confirmation. Pas de carte en mode visiteur (sans compte).
type Card = { to: 'support' | 'admin'; subject: string; message: string };
function splitContact(t: string, keep: boolean): { text: string; card?: Card } {
  const i = t.indexOf('[[CONTACT'); if (i < 0) return { text: t };
  const m = t.match(/\[\[CONTACT\s*(\{[\s\S]*?\})\s*\]\]/); if (!m || !keep) return { text: t.slice(0, i).trimEnd() };
  try { const j = JSON.parse(m[1]); if ((j.to === 'support' || j.to === 'admin') && typeof j.subject === 'string' && typeof j.message === 'string') return { text: (t.slice(0, i) + t.slice(i + m[0].length)).trim(), card: { to: j.to, subject: j.subject.slice(0, 120), message: j.message.slice(0, 2000) } }; } catch { /* JSON invalide : ignoré */ }
  return { text: t.slice(0, i).trimEnd() };
}
function ContactCard({ card }: { card: Card }) {
  const [subject, setSubject] = useState(card.subject), [message, setMessage] = useState(card.message), [st, setSt] = useState<'idle' | 'sending' | 'sent' | 'off'>('idle'), [err, setErr] = useState('');
  const who = card.to === 'support' ? 'au support' : 'à l’administrateur';
  if (st === 'off') return <div className="ai-contact mut">Envoi annulé.</div>;
  if (st === 'sent') return <div className="ai-contact ok" role="status">Message transmis {who}. Une copie vous a été envoyée par e-mail ; la réponse arrivera sur votre adresse.</div>;
  const ok = subject.trim().length >= 3 && message.trim().length >= 5 && st !== 'sending';
  const send = async () => { setErr(''); setSt('sending'); try { await api('/api/ai/contact', { method: 'POST', body: JSON.stringify({ to: card.to, subject, message }) }); setSt('sent'); } catch (e) { setErr(msg(e)); setSt('idle'); } };
  return <div className="ai-contact"><b>Message {who}</b><small className="mut">Relisez et modifiez-le avant l’envoi.</small>
    <input className="in" aria-label="Objet" maxLength={120} value={subject} onChange={e => setSubject(e.target.value)} /><textarea className="in" aria-label="Message" rows={5} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} />
    {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}<div className="ai-contact-b"><button type="button" className="btn p" disabled={!ok} onClick={send}>{st === 'sending' ? 'Envoi…' : `Envoyer ${who}`}</button><button type="button" className="btn" disabled={st === 'sending'} onClick={() => setSt('off')}>Annuler</button></div></div>;
}
function Act({ label, on, disabled, onClick, children }: { label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" className={'ai-act' + (on ? ' on' : '')} disabled={disabled} onClick={onClick} aria-pressed={on}><i>{children}</i><span>{label}</span></button>;
}
// visitor : version publique (accueil, contact) : sans compte, sans historique enregistré, conversation gardée dans le navigateur uniquement.
export default function CoinveraAI({ visitor = false }: { visitor?: boolean }) {
  const ask = useConfirm(); const [open, setOpen] = useState(false), [big, setBig] = useState(false), [view, setView] = useState<'chat' | 'history'>('chat');
  const [msgs, setMsgs] = useState<M[]>([]), [chatId, setChatId] = useState<string | null>(null), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [hist, setHist] = useState<H[] | null>(null), [mounted, setMounted] = useState(false);
  const [edit, setEdit] = useState<{ i: number; t: string } | null>(null), [copied, setCopied] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null), inp = useRef<HTMLTextAreaElement>(null), abort = useRef<AbortController | null>(null);
  useEffect(() => { setMounted(true); try { setBig(localStorage.getItem(SIZE_KEY) === 'l'); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem(SIZE_KEY, big ? 'l' : 'n'); } catch {} }, [big]);
  const count = msgs.length, last = msgs[count - 1]?.t;   // aimer un message ne doit pas faire défiler la conversation
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [count, last, open, view]);
  useEffect(() => { if (open && view === 'chat') setTimeout(() => inp.current?.focus(), 60); }, [open, view]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [open]);
  useEffect(() => { if (!visitor || busy || !chatId || !msgs.some(x => x.r === 'u')) return; const done = msgs.filter(x => x.t.trim()).slice(-30).map(x => ({ ...x, t: x.t.slice(0, 4000) })); const first = done.find(x => x.r === 'u')?.t ?? 'Conversation'; vWrite([{ id: chatId, title: first.slice(0, 60), updatedAt: Date.now(), messages: done }, ...vRead().filter(x => x.id !== chatId)]); }, [visitor, busy, chatId, msgs]);
  const loadHist = useCallback(async () => { if (visitor) { setHist(vRead().map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))); return; } try { setHist((await api('/api/ai/chats')).items); } catch (e) { setErr(msg(e)); setHist([]); } }, []);
  const fresh = () => { abort.current?.abort(); setEdit(null); setMsgs([]); setChatId(null); setErr(''); setView('chat'); setBusy(false); };
  async function openChat(id: string) { setEdit(null); if (visitor) { const c = vRead().find(x => x.id === id); if (c) { setMsgs(c.messages); setChatId(id); setErr(''); setView('chat'); } return; } try { const d = await api('/api/ai/chats/' + id); setMsgs(d.messages); setChatId(id); setErr(''); setView('chat'); } catch (e) { setErr(msg(e)); } }
  async function delChat(id: string) { if (!(await ask({ title: 'Supprimer cette conversation ?', message: 'Elle sera effacée définitivement de votre historique.', confirmLabel: 'Supprimer', danger: true }))) return; if (visitor) { vWrite(vRead().filter(x => x.id !== id)); if (id === chatId) fresh(); loadHist(); return; } try { await api('/api/ai/chats/' + id, { method: 'DELETE' }); if (id === chatId) fresh(); loadHist(); } catch (e) { setErr(msg(e)); } }
  async function delAll() { if (!(await ask({ title: 'Effacer tout l’historique ?', message: 'Toutes vos conversations avec Coinvera AI seront supprimées définitivement.', confirmLabel: 'Tout effacer', danger: true }))) return; if (visitor) { vWrite([]); fresh(); setHist([]); setView('history'); return; } try { await api('/api/ai/chats', { method: 'DELETE' }); fresh(); setHist([]); setView('history'); } catch (e) { setErr(msg(e)); } }
  async function send(q?: string, from?: number) {
    const m = (q ?? text).trim(); if (!m || busy) return; if (visitor && !chatId) setChatId('v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); setErr(''); if (q === undefined) setText(''); setBusy(true);
    const before = msgs, base = from === undefined ? msgs : msgs.slice(0, from), replace = from === undefined || msgs[from].x || visitor ? undefined : { text: msgs[from].t, nth: nthFromEnd(msgs, from) };
    const at = Date.now(); setMsgs([...base, { r: 'u', t: m, at }, { r: 'a', t: '', at }]);
    const ac = new AbortController(); abort.current = ac;
    try {
      const tok = visitor ? undefined : await auth.currentUser?.getIdToken();
      const thread = [...base.filter(x => x.t.trim()), { r: 'u' as const, t: m }].slice(-10).map(x => ({ role: x.r === 'u' ? 'user' : 'assistant', content: x.t.slice(0, 1000) }));
      const r = visitor
        ? await fetch('/api/ai/public', { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: thread }) })
        : await fetch('/api/ai/chat', { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify({ chatId: chatId ?? undefined, message: m, replace }) });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'error'); }
      const id = r.headers.get('X-Chat-Id'); if (id) setChatId(id);
      const rd = r.body.getReader(), dec = new TextDecoder(); let acc = '';
      for (;;) { const { done, value } = await rd.read(); if (done) break; acc += dec.decode(value, { stream: true }); setMsgs(x => { const c = [...x]; c[c.length - 1] = { r: 'a', t: acc, at: c[c.length - 1].at }; return c; }); }
      if (!acc.trim()) throw new Error('ai_unavailable');
    } catch (e) {
      // Rien reçu : le serveur n'a rien enregistré. Un remplacement est annulé ; un nouveau message est marqué « non enregistré ».
      const fail = (e as Error).name !== 'AbortError';
      setMsgs(x => { const l = x[x.length - 1]; if (!l || l.r !== 'a' || l.t) return x; if (from !== undefined) return before; const c = x.slice(0, -1); if (!visitor) c[c.length - 1] = { ...c[c.length - 1], x: true }; return c; });
      if (fail) setErr(msg(e)); }
    setBusy(false); abort.current = null;
  }
  const shown = (m: M) => m.r === 'u' ? m.t : splitContact(m.t, !visitor).text;
  async function copyMsg(i: number) { try { await navigator.clipboard.writeText(shown(msgs[i])); setCopied(i); setTimeout(() => setCopied(null), 1500); } catch { setErr('Copie impossible sur cet appareil.'); } }
  async function patchChat(action: 'delete' | 'like' | 'unlike', i: number) { if (visitor || !chatId || msgs[i].x) return null; return api('/api/ai/chats/' + chatId, { method: 'PATCH', body: JSON.stringify({ action, text: msgs[i].t, nth: nthFromEnd(msgs, i) }) }); }
  async function delMsg(i: number) {
    if (!(await ask({ title: 'Supprimer ce message ?', message: 'Votre message et la réponse qui le suit seront effacés.', confirmLabel: 'Supprimer', danger: true }))) return;
    try { await patchChat('delete', i); } catch (e) { setErr(msg(e)); return; }
    const next = dropExchange(msgs, i); setMsgs(next); setErr(''); setEdit(null);
    if (!next.length) { if (visitor) vWrite(vRead().filter(x => x.id !== chatId)); setChatId(null); }
  }
  async function like(i: number) {
    const on = !msgs[i].like; setMsgs(x => x.map((m, k) => k === i ? { ...m, like: on } : m));
    try { await patchChat(on ? 'like' : 'unlike', i); } catch (e) { setMsgs(x => x.map((m, k) => k === i ? { ...m, like: !on } : m)); setErr(msg(e)); }
  }
  // Relancer : le dernier message est remplacé avec une nouvelle réponse ; un message plus ancien est renvoyé à la suite, sans rien effacer.
  const retry = (i: number) => { setEdit(null); send(msgs[i].t, msgs.slice(i + 1).some(m => m.r === 'u') ? undefined : i); };
  async function saveEdit() {
    if (!edit || !edit.t.trim() || busy) return; const { i, t } = edit;
    if (msgs.slice(i + 1).some(m => m.r === 'u') && !(await ask({ title: 'Modifier ce message ?', message: 'Les messages qui suivent seront remplacés par la nouvelle réponse.', confirmLabel: 'Modifier', danger: true }))) return;
    setEdit(null); send(t, msgs[i].x && msgs.slice(i + 1).some(m => m.r === 'u') ? undefined : i);
  }
  const launcher = <button className={'ai-btn' + (open ? ' on' : '')} onClick={() => { setOpen(o => !o); }} aria-haspopup="dialog" aria-expanded={open} title="Coinvera AI"><AiAvatar size={30} plain /><span className="ai-btn-t">Coinvera AI</span></button>;
  const panel = open && mounted && createPortal(
    <section className={'ai-panel' + (big ? ' big' : '')} role="dialog" aria-label="Coinvera AI" aria-modal="false">
      <header className="ai-h"><div className="ai-logo"><AiAvatar size={40} /></div><div style={{ minWidth: 0 }}><b>Coinvera AI</b><div className="ai-sub">{busy ? 'Rédaction en cours…' : 'Assistant de la plateforme'}</div></div>
        <div className="ai-tools"><button aria-label="Nouvelle conversation" title="Nouvelle conversation" onClick={fresh}><MessageSquarePlus size={17} /></button>
          <button aria-label="Historique" title="Historique" className={view === 'history' ? 'on' : ''} onClick={() => { if (view === 'history') setView('chat'); else { setView('history'); loadHist(); } }}><Clock size={17} /></button>
          <button aria-label={big ? 'Réduire' : 'Agrandir'} title={big ? 'Réduire' : 'Agrandir'} className="ai-zoom" onClick={() => setBig(b => !b)}>{big ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
          <button aria-label="Fermer" title="Fermer" onClick={() => setOpen(false)}><X size={18} /></button></div></header>
      {view === 'history' ? <div className="ai-body"><div className="ai-hist">{visitor && <p className="mut" style={{ fontSize: 12.5, margin: '0 2px 4px' }}>Vos conversations sont gardées sur cet appareil uniquement.</p>}{hist == null ? <div className="skel" style={{ height: 52 }} /> : !hist.length ? <p className="mut" style={{ textAlign: 'center', padding: '30px 10px' }}>Aucune conversation pour le moment.</p> : hist.map(h => <div key={h.id} className={'ai-hi' + (h.id === chatId ? ' cur' : '')}><button className="ai-hi-b" onClick={() => openChat(h.id)}><b>{h.title}</b><span>{ago(h.updatedAt)}</span></button><button className="ai-hi-d" aria-label="Supprimer" onClick={() => delChat(h.id)}><Trash2 size={15} /></button></div>)}
        {!!hist?.length && <button className="btn sm d" style={{ margin: '12px auto 0' }} onClick={delAll}>Effacer tout l’historique</button>}</div></div> :
        <div className="ai-body"><div className="ai-msgs">{!msgs.length && <div className="ai-empty"><div className="ai-logo lg"><AiAvatar size={72} /></div><h3>Bonjour, comment puis-je vous aider ?</h3><p>{visitor ? 'Posez-moi vos questions sur Coinvera : tarifs, fonctionnalités, plugins, cartes virtuelles, API et pays couverts.' : 'Posez-moi vos questions sur vos paiements, retraits, cartes virtuelles, API ou la sécurité de votre compte.'}</p><div className="ai-sg">{(visitor ? SUGGEST_V : SUGGEST).map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}</div></div>}
          {msgs.map((m, i) => { const writing = busy && i === msgs.length - 1; return <div key={i} className={'ai-turn ' + m.r}><div className={'ai-m ' + (m.r === 'u' ? 'u' : 'a')}>{m.r === 'a' && <div className="ai-av"><AiAvatar size={26} /></div>}{edit?.i === i ? <div className="ai-edit"><textarea className="in" aria-label="Modifier le message" rows={3} maxLength={2000} autoFocus value={edit.t} onChange={e => setEdit({ i, t: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); saveEdit(); } }} /><div><button type="button" className="btn sm" onClick={() => setEdit(null)}>Annuler</button><button type="button" className="btn sm p" disabled={busy || !edit.t.trim()} onClick={saveEdit}>Envoyer</button></div></div> : <div className="ai-bub">{m.r === 'u' ? m.t : m.t ? (() => { const c = splitContact(m.t, !visitor && !writing); return <>{c.text && <Md t={c.text} onNav={() => { if (window.innerWidth <= 560) setOpen(false); }} />}{c.card && <ContactCard card={c.card} />}</>; })() : <span className="ai-dots" aria-label="Rédaction"><i /><i /><i /></span>}</div>}</div>
            {edit?.i !== i && m.t && !!m.at && <time className="ai-time" dateTime={new Date(m.at).toISOString()}>{heure(m.at)}</time>}
            {edit?.i !== i && m.t && !writing && <div className="ai-acts"><Act label={copied === i ? 'copié' : 'copier'} onClick={() => copyMsg(i)}>{copied === i ? <Check size={14} /> : <Copy size={14} />}</Act>
              {m.r === 'u' ? <><Act label="modifier" disabled={busy} onClick={() => setEdit({ i, t: m.t })}><Pencil size={14} /></Act><Act label="relancer" disabled={busy} onClick={() => retry(i)}><RotateCcw size={14} /></Act><Act label="supprimer" disabled={busy} onClick={() => delMsg(i)}><Trash2 size={14} /></Act></>
                : <Act label="j’aime" on={!!m.like} disabled={busy} onClick={() => like(i)}><Heart size={14} fill={m.like ? 'currentColor' : 'none'} /></Act>}</div>}</div>; })}
          {err && <div className="err" role="alert" style={{ textAlign: 'center' }}>{err}</div>}<div ref={end} /></div></div>}
      {view === 'chat' && <form className="ai-f" onSubmit={e => { e.preventDefault(); send(); }}><textarea ref={inp} rows={1} value={text} maxLength={2000} placeholder="Écrivez votre question…" aria-label="Votre message" onChange={e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {busy ? <button type="button" className="ai-send stop" aria-label="Arrêter" onClick={() => abort.current?.abort()}><Square size={15} /></button> : <button className="ai-send" aria-label="Envoyer" disabled={!text.trim()}><ArrowUp size={18} /></button>}</form>}
      {view === 'chat' && <div className="ai-foot">Coinvera AI peut se tromper : vérifiez les informations importantes.{visitor && <> Pour une demande sur votre compte, utilisez la <a href="/contact">page Contact</a>.</>}</div>}
    </section>, document.body);
  return <>{launcher}{panel}</>;
}
