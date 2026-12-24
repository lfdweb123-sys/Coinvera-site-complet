import Link from 'next/link';
import { Header, Footer } from '@/components/Site';
import PageHero from '@/components/PageHero';
export const metadata = { title: 'Page introuvable', robots: { index: false, follow: true } };
export default function NotFound() {
  return <><Header /><PageHero v={1} eyebrow="Erreur 404" title="Cette page n’existe pas" sub="L’adresse a peut-être changé ou contient une faute de frappe." />
    <main className="sec"><div className="wrap"><nav className="chips" aria-label="Pages utiles">{[['/', 'Accueil'], ['/pricing', 'Tarifs'], ['/cartes', 'Cartes virtuelles'], ['/esim', 'eSIM'], ['/helpcenter', 'Centre d’aide'], ['/contact', 'Contact']].map(([h, l]) => <Link className="chip" key={h} href={h}>{l}</Link>)}</nav></div></main><Footer /></>;
}
