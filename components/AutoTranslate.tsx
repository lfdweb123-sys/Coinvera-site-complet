'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Check, Globe, Languages, X } from 'lucide-react';
import { CONSENT_KEY, readConsent, SNOOZE_KEY } from '@/lib/consent';
import { cookieValue, choiceValue, detect, isLang, LANGS, PRIVATE, readChoice, RTL, STORE_KEY, T, type Lang } from '@/lib/translate';
// Traduction automatique des pages publiques. Un popup propose de traduire dans la langue du navigateur ; le traducteur de Google n'est chargé qu'APRÈS l'accord du visiteur.
// Les zones privées (tableau de bord, admin, connexion) portent translate="no" : leur contenu n'est jamais envoyé au traducteur. Les blocs de code ne sont jamais traduits.
const COOKIE = 'googtrans';
const lsGet = () => { try { return localStorage.getItem(STORE_KEY); } catch { return null; } };
const lsSet = (v: string) => { try { localStorage.setItem(STORE_KEY, v); } catch { /* stockage indisponible : le choix vaut pour la page en cours */ } };
const snoozed = () => { try { return sessionStorage.getItem('cv_lang_snooze') === '1'; } catch { return false; } };
const snooze = () => { try { sessionStorage.setItem('cv_lang_snooze', '1'); } catch { /* ignoré */ } };
const setCookie = (l: Lang | null) => {
  const host = location.hostname, secure = location.protocol === 'https:' ? '; Secure' : '';
  for (const dom of ['', `; domain=${host}`, `; domain=.${host}`]) document.cookie = `${COOKIE}=${l ? cookieValue(l) : ''}; path=/${dom}; SameSite=Lax${secure}; ${l ? 'max-age=31536000' : 'expires=Thu, 01 Jan 1970 00:00:00 GMT'}`;
};
const nameOf = (l: Lang) => { try { const n = new Intl.DisplayNames([l], { type: 'language' }).of(l) ?? l; return n.charAt(0).toLocaleUpperCase(l) + n.slice(1); } catch { return l; } };
// Le traducteur remplace des morceaux de texte dans la page : sans ce correctif connu, React plante lorsqu'il retire ou déplace un nœud que le traducteur a déjà remplacé.
let patched = false;
function patchDom() {
  if (patched) return; patched = true;
  const rc = Node.prototype.removeChild, ib = Node.prototype.insertBefore;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T { return child.parentNode !== this ? child : rc.call(this, child) as T; };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, n: T, ref: Node | null): T { return ref && ref.parentNode !== this ? n : ib.call(this, n, ref) as T; };
}
const protect = () => document.querySelectorAll('pre, code, kbd, samp').forEach(e => { e.classList.add('notranslate'); e.setAttribute('translate', 'no'); });
let loaded = false;
function start(l: Lang) {
  patchDom(); protect(); setCookie(l);                                   // le cookie suffit à traduire dès l'initialisation ; le menu caché est piloté en plus pour un changement de langue sans rechargement
  const apply = (n = 0) => { const s = document.querySelector<HTMLSelectElement>('select.goog-te-combo'); if (s) { if (s.value !== l) { s.value = l; s.dispatchEvent(new Event('change')); } } else if (n < 40) setTimeout(() => apply(n + 1), 200); };
  if (loaded) { apply(); return; } loaded = true;
  (window as any).googleTranslateElementInit = () => { new (window as any).google.translate.TranslateElement({ pageLanguage: 'fr', includedLanguages: LANGS.join(','), autoDisplay: false }, 'cv-gt'); apply(); };
  const s = document.createElement('script'); s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'; s.async = true;
  const n = document.querySelector<HTMLScriptElement>('script[nonce]'); if (n?.nonce) s.nonce = n.nonce;   // jeton CSP (voir proxy.ts), comme pour les autres scripts tiers
  s.onerror = () => { loaded = false; };
  document.head.appendChild(s);
}
export default function AutoTranslate() {
  const path = usePathname(), [ask, setAsk] = useState<Lang | null>(null), [on, setOn] = useState<Lang | null>(null), card = useRef<HTMLDivElement>(null);
  const priv = PRIVATE.test(path || '');
  useEffect(() => {
    const c = readChoice(lsGet());
    if (c && 'lang' in c) { setOn(c.lang); start(c.lang); return; }
    if (c || snoozed()) return;
    const d = detect(navigator.languages?.length ? navigator.languages : [navigator.language]);
    if (!d) return;
    // Un seul popup à la fois : tant que la bande de cookies attend une réponse, la proposition de traduction patiente.
    const pending = () => { try { return !readConsent(localStorage.getItem(CONSENT_KEY)) && sessionStorage.getItem(SNOOZE_KEY) !== '1'; } catch { return false; } };
    let t: ReturnType<typeof setTimeout> | undefined; const go = () => { t = setTimeout(() => setAsk(d), 1400); };   // petit délai : le popup n'apparaît pas par-dessus le premier affichage
    if (pending()) window.addEventListener('cv-consent', go, { once: true }); else go();
    return () => { clearTimeout(t); window.removeEventListener('cv-consent', go); };
  }, []);
  useEffect(() => { if (on) protect(); }, [path, on]);
  const accept = useCallback((l: Lang) => { lsSet(choiceValue(l)); setAsk(null); setOn(l); start(l); }, []);
  const decline = useCallback(() => { lsSet(choiceValue('fr')); setAsk(null); }, []);
  const later = useCallback(() => { snooze(); setAsk(null); }, []);
  const original = () => { lsSet(choiceValue('fr')); setCookie(null); location.reload(); };   // retour au français : le rechargement restaure la page d'origine, sans résidu du traducteur
  useEffect(() => { if (!ask) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && later(); document.addEventListener('keydown', k); card.current?.querySelector<HTMLButtonElement>('button.p')?.focus({ preventScroll: true }); return () => document.removeEventListener('keydown', k); }, [ask, later]);
  const l = ask ?? on, t = l ? T[l] : null;
  return <><div id="cv-gt" aria-hidden="true" translate="no" className="notranslate tr-hid" />
    {ask && t && !priv && <div className="tr-wrap" translate="no"><div ref={card} className="tr-card notranslate" role="dialog" aria-modal="false" aria-labelledby="tr-t" dir={RTL(ask) ? 'rtl' : 'ltr'} lang={ask}>
      <button type="button" className="tr-x" aria-label={t.close} onClick={later}><X size={18} /></button>
      <div className="tr-ic"><Languages size={24} aria-hidden="true" /></div>
      <div className="tr-tx"><h2 id="tr-t">{t.title}</h2><p>{t.body.replace('{l}', nameOf(ask))}</p></div>
      <div className="tr-act"><button type="button" className="btn p" onClick={() => accept(ask)}><Check size={16} aria-hidden="true" />{t.yes} · {nameOf(ask)}</button><button type="button" className="btn" onClick={decline}>{t.no}</button></div>
      <small className="tr-note">{t.note}</small></div></div>}
    {on && t && !priv && !ask && <button type="button" className="tr-chip notranslate" translate="no" onClick={original} dir={RTL(on) ? 'rtl' : 'ltr'} lang={on} title={t.orig}><Globe size={15} aria-hidden="true" /><span>{nameOf(on)}</span><i aria-hidden="true">·</i><span>{t.orig}</span></button>}</>;
}
