import Link from 'next/link';
import { Check } from 'lucide-react';
import { Header, Footer } from '@/components/Site';
import PageHero from '@/components/PageHero';
import CtaLink from '@/components/Cta';
import { SITE } from '@/lib/site';
// Gabarit des pages « carte virtuelle » et « À propos ». Le texte est propre à chaque page ; les données structurées reprennent exactement ce qui est affiché.
export type Block = { h: string; p?: string[]; steps?: [string, string][]; ul?: string[]; sub?: [string, string][] };
export type Faq = [string, string][];
export const CARD_LINKS: [string, string][] = [['/carte-bancaire-virtuelle-afrique', 'Carte virtuelle en Afrique'], ['/carte-visa-virtuelle-benin', 'Carte Visa virtuelle au Bénin'], ['/carte-virtuelle-cote-ivoire', 'Carte virtuelle en Côte d’Ivoire'], ['/carte-virtuelle-senegal', 'Carte virtuelle au Sénégal'], ['/carte-virtuelle-cameroun', 'Carte virtuelle au Cameroun']];
const Ld = ({ j }: { j: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(j).replace(/</g, '\\u003c') }} />;
export default function CardPage({ path, name, eyebrow, title, sub, blocks, faq = [], links, service = true, updated = '24 décembre 2026' }: { path: string; name: string; eyebrow: string; title: string; sub: string; blocks: Block[]; faq?: Faq; links: [string, string][]; service?: boolean; updated?: string }) {
  const url = SITE + path, org = { '@type': 'Organization', '@id': SITE + '/#organization', name: 'Coinvera', url: SITE };
  const ld: object[] = [
    { '@context': 'https://schema.org', '@type': service ? 'WebPage' : 'AboutPage', '@id': url + '#webpage', url, name, description: sub, inLanguage: 'fr', isPartOf: { '@type': 'WebSite', '@id': SITE + '/#website', name: 'Coinvera', url: SITE }, about: org },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Accueil', SITE], [name, url]].map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) },
    ...(service ? [{ '@context': 'https://schema.org', '@type': 'Service', name, serviceType: 'Carte bancaire virtuelle', url, provider: org }] : [{ '@context': 'https://schema.org', ...org }]),
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : []),
  ];
  return <><Header />{ld.map((j, i) => <Ld key={i} j={j} />)}<PageHero v={1} eyebrow={eyebrow} title={title} sub={sub} />
    <main className="sec"><div className="wrap"><article className="card post">
      <nav className="crumb" aria-label="Fil d’Ariane"><Link href="/">Accueil</Link> / {name}</nav>
      {blocks.map(b => <section key={b.h}><h2>{b.h}</h2>{b.p?.map(t => <p key={t}>{t}</p>)}{b.sub?.map(([h, t]) => <div key={h}><h3>{h}</h3><p>{t}</p></div>)}{b.steps && <ol>{b.steps.map(([h, t]) => <li key={h}><b>{h}.</b> {t}</li>)}</ol>}{b.ul && <ul>{b.ul.map(t => <li key={t}>{t}</li>)}</ul>}</section>)}
      {faq.length > 0 && <section><h2>Questions fréquentes</h2>{faq.map(([q, a]) => <details className="faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>}
      <div className="pmore"><h3>Pages liées</h3><div className="chips">{links.map(([h, l]) => <Link className="chip" key={h} href={h}>{l}</Link>)}</div></div>
      <div className="pcta"><CtaLink className="btn p lg" guest={['/register', 'Créer un compte gratuitement']} user={service ? ['/dashboard/cards', 'Ouvrir mes cartes'] : ['/dashboard', 'Tableau de bord']}><Check size={18} /></CtaLink></div>
      <p className="mut" style={{ fontSize: 13 }}>Dernière mise à jour : {updated}. Coinvera LLC n’est pas une banque.</p>
    </article></div></main><Footer /></>;
}
