'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, Link2, Search, LifeBuoy, X } from 'lucide-react';
import { CATS, slugOf, type Article } from '@/lib/help';
// Centre d'aide : recherche sans accents (tous les mots doivent correspondre), catégories avec compteur, questions populaires et lien direct vers chaque question (#...).
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const stem = (t: string) => (t.length > 4 ? t.replace(/(ees?|es|e|s|x)$/, '') : t);   // tolère pluriels et féminins : « bancaires » trouve « bancaire », « refusée » trouve « refusé »
export default function HelpCenter({ articles }: { articles: Article[] }) {
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [copied, setCopied] = useState('');
  const items = useMemo(() => articles.map(a => ({ ...a, id: slugOf(a.q), nq: norm(a.q), nk: norm(`${a.k ?? ''} ${a.cat}`), na: norm(a.a) })), [articles]);
  const counts = useMemo(() => Object.fromEntries(CATS.map(([c]) => [c, items.filter(a => a.cat === c).length])), [items]);
  const terms = norm(q).split(/\s+/).filter(Boolean).map(stem), searching = terms.length > 0;
  // Pertinence : un mot dans la question compte 3, dans les mots-clés 2, dans la réponse 1 ; à score égal, l'ordre du centre d'aide est conservé.
  const list = useMemo(() => items.filter(a => (!cat || a.cat === cat) && terms.every(t => a.nq.includes(t) || a.nk.includes(t) || a.na.includes(t)))
    .map((a, i) => ({ a, i, sc: terms.reduce((n, t) => n + (a.nq.includes(t) ? 3 : 0) + (a.nk.includes(t) ? 2 : 0) + (a.na.includes(t) ? 1 : 0), 0) })).sort((x, y) => y.sc - x.sc || x.i - y.i).map(x => x.a), [items, cat, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const popular = useMemo(() => items.filter(a => a.top), [items]);
  // Lien direct : ouvre la question, quelle que soit la recherche ou la catégorie en cours.
  useEffect(() => {
    const go = () => { const id = decodeURIComponent(location.hash.slice(1)); if (!id || !items.some(a => a.id === id)) return; setQ(''); setCat(''); setTimeout(() => { const el = document.getElementById(id) as HTMLDetailsElement | null; if (el) { el.open = true; el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, 60); };
    go(); window.addEventListener('hashchange', go); return () => window.removeEventListener('hashchange', go);
  }, [items]);
  const open = (id: string) => { setQ(''); setCat(''); history.replaceState(null, '', '#' + id); window.dispatchEvent(new Event('hashchange')); };
  const copy = (id: string) => { navigator.clipboard?.writeText(`${location.origin}${location.pathname}#${id}`).then(() => { setCopied(id); setTimeout(() => setCopied(''), 1600); }).catch(() => {}); };
  const Q = (a: typeof items[number], tag = false) => <details className="faq" id={a.id} key={a.id}><summary>{a.q}{tag && <small className="hq-cat">{a.cat}</small>}</summary><p>{a.a}</p>
    <button type="button" className="hq-link" onClick={() => copy(a.id)} aria-label={`Copier le lien de la question : ${a.q}`}>{copied === a.id ? <><Check size={14} aria-hidden /> Lien copié</> : <><Link2 size={14} aria-hidden /> Copier le lien</>}</button></details>;
  const groups = CATS.map(([c]) => [c, items.filter(a => a.cat === c)] as const).filter(([, l]) => l.length);
  return <><div style={{ maxWidth: 640, marginTop: -26, position: 'relative', zIndex: 3 }}><div style={{ position: 'relative' }}><Search size={20} style={{ position: 'absolute', left: 18, top: 18, color: 'var(--mut)' }} aria-hidden /><input className="in" type="search" style={{ paddingLeft: 48, paddingRight: q ? 46 : undefined, minHeight: 56, borderRadius: 14, boxShadow: 'var(--sh)' }} placeholder={`Rechercher parmi ${items.length} réponses…`} value={q} onChange={e => setQ(e.target.value)} aria-label="Rechercher dans l’aide" />
    {q && <button type="button" className="hq-x" onClick={() => setQ('')} aria-label="Effacer la recherche"><X size={18} aria-hidden /></button>}</div></div>
    {!searching && !cat && <section aria-label="Questions populaires" style={{ margin: '30px 0 0' }}><h2 style={{ fontSize: 20, marginBottom: 12 }}>Questions populaires</h2><div className="hq-pop">{popular.map(a => <button type="button" key={a.id} className="chip" onClick={() => open(a.id)}>{a.q}</button>)}</div></section>}
    <div className="g3" style={{ margin: '30px 0' }}>{CATS.map(([c, d]) => <button type="button" key={c} className={'card hcat' + (cat === c ? ' on' : '')} aria-pressed={cat === c} style={cat === c ? { borderColor: 'var(--brand)' } : undefined} onClick={() => setCat(cat === c ? '' : c)}><div className="ic" style={{ margin: 0 }}><LifeBuoy size={22} aria-hidden /></div><div><h3 style={{ fontSize: 18 }}>{c} <small className="mut" style={{ fontWeight: 500 }}>({counts[c]})</small></h3><p className="mut" style={{ margin: '4px 0 0' }}>{d}</p></div></button>)}</div>
    <h2 style={{ fontSize: 26, marginBottom: 16 }}>{searching ? `${list.length} résultat${list.length > 1 ? 's' : ''}` : cat || 'Toutes les questions'}</h2>
    <div role="status" className="sr">{searching ? `${list.length} résultats` : ''}</div>
    {!list.length ? <div className="empty"><b>Aucun résultat</b>Essayez d’autres mots-clés (par exemple « retrait », « carte », « API ») ou contactez le support.</div>
      : searching || cat ? list.map(a => Q(a, !cat)) : groups.map(([c, l]) => <section key={c} aria-label={c} style={{ marginBottom: 26 }}><h3 className="hq-h">{c}</h3>{l.map(a => Q(a))}</section>)}</>;
}
