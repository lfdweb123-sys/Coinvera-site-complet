'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Cookie, ShieldCheck } from 'lucide-react';
import { CONSENT_KEY, consentValue, readConsent, SNOOZE_KEY } from '@/lib/consent';
// Bande de consentement aux cookies : « Tout accepter » et « Tout refuser » ont le même poids ; « Continuer sans accepter » ferme la bande pour la visite SANS enregistrer de choix (la question revient à la prochaine visite).
// Tant qu'aucun accord n'est donné, Google Tag Manager reste en mode « refusé » (voir CONSENT_SCRIPT dans le layout). Le lien « Gérer mes cookies » du pied de page rouvre la bande.
const lsGet = () => { try { return localStorage.getItem(CONSENT_KEY); } catch { return null; } };
const lsSet = (v: string) => { try { localStorage.setItem(CONSENT_KEY, v); } catch { /* stockage indisponible : le choix vaut pour la page en cours */ } };
const snoozed = () => { try { return sessionStorage.getItem(SNOOZE_KEY) === '1'; } catch { return false; } };
const gtag = (...a: unknown[]) => (window as unknown as { gtag?: (...x: unknown[]) => void }).gtag?.(...a);   // définie dans <head> par CONSENT_SCRIPT, avant Google Tag Manager
// Retrait de l'accord : suppression des cookies de mesure déjà posés par Google (_ga, _gid, _gcl…).
const purge = () => {
  const host = location.hostname, parts = host.split('.'), doms = ['', host, '.' + host, ...(parts.length > 2 ? ['.' + parts.slice(-2).join('.')] : [])];
  for (const n of document.cookie.split('; ').map(c => c.split('=')[0]).filter(n => /^(_ga|_gid|_gat|_gcl|_gac|_fbp)/.test(n))) for (const d of doms) document.cookie = `${n}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT${d ? `; domain=${d}` : ''}`;
};
const apply = (a: boolean) => { const s = a ? 'granted' : 'denied'; gtag('consent', 'update', { ad_storage: s, analytics_storage: s, ad_user_data: s, ad_personalization: s }); if (!a) purge(); };
export default function CookieBanner() {
  const [open, setOpen] = useState(false), [more, setMore] = useState(false), [first, setFirst] = useState(true);
  useEffect(() => {
    const c = readConsent(lsGet()); if (c) apply(c.a);
    let t: ReturnType<typeof setTimeout> | undefined; if (!c && !snoozed()) t = setTimeout(() => setOpen(true), 500);
    const reopen = () => { setFirst(false); setMore(true); setOpen(true); }; window.addEventListener('cv-cookies-open', reopen);
    return () => { clearTimeout(t); window.removeEventListener('cv-cookies-open', reopen); };
  }, []);
  const done = useCallback(() => { setOpen(false); setMore(false); window.dispatchEvent(new Event('cv-consent')); }, []);
  const choose = (a: boolean) => { lsSet(consentValue(a)); apply(a); done(); };
  const skip = useCallback(() => { try { sessionStorage.setItem(SNOOZE_KEY, '1'); } catch { /* ignoré */ } done(); }, [done]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && skip(); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [open, skip]);
  if (!open) return null;
  // Sur la caisse (sous-domaine ou /caisse), le lien reste sur la caisse.
  const sub = location.hostname.startsWith('caisse.'), caisse = sub || location.pathname.startsWith('/caisse'), privacy = caisse ? (sub ? '' : '/caisse') + '/confidentialite#s6' : '/privacy#s6';
  return <section className="ck-bar" role="region" aria-labelledby="ck-t" aria-describedby="ck-d"><div className="ck-in">
    <div className="ck-ic" aria-hidden="true"><Cookie size={24} /></div>
    <div className="ck-tx"><h2 id="ck-t">Votre vie privée, votre choix</h2>
      <p id="ck-d">Nous utilisons des cookies essentiels au fonctionnement et à la sécurité du site. Avec votre accord, nous mesurons aussi l’audience pour améliorer {caisse ? 'La caisse' : 'Coinvera'}. Vous pouvez changer d’avis à tout moment. <Link href={privacy}>En savoir plus</Link></p>
      <button type="button" className="ck-det" aria-expanded={more} aria-controls="ck-more" onClick={() => setMore(!more)}>Détails des cookies<ChevronDown size={15} aria-hidden="true" /></button></div>
    <div className="ck-act"><button type="button" className="btn p" onClick={() => choose(true)}>Tout accepter</button><button type="button" className="btn" onClick={() => choose(false)}>Tout refuser</button>{first && <button type="button" className="ck-skip" onClick={skip}>Continuer sans accepter</button>}</div>
    {more && <div id="ck-more" className="ck-more"><div><b><ShieldCheck size={15} aria-hidden="true" /> Essentiels · toujours actifs</b><p>Connexion et session, sécurité et anti-fraude, thème d’affichage, langue, mémorisation de votre choix de cookies.</p></div>
      <div><b><Cookie size={15} aria-hidden="true" /> Mesure d’audience · avec votre accord</b><p>Google Tag Manager et Google Analytics : pages vues, provenance des visites. Aucune donnée de paiement ni de compte n’est transmise. Désactivé tant que vous n’avez pas accepté.</p></div></div>}
  </div></section>;
}
