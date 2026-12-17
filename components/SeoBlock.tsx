import Link from 'next/link';
import { SITE } from '@/lib/site';
import { SEO_IMAGES, imgId } from '@/lib/seo-images';
// Bloc SEO d'une page publique : image décrite (alt, dimensions, chargement différé), données structurées (WebPage, fil d'Ariane, FAQ visible, logiciel pour les plugins).
// Aucune note ni avis : seules des informations réellement affichées sur la page sont balisées.
const PLUGINS = new Set(['woocommerce', 'dons', 'factures', 'abonnements', 'billetterie', 'relances-whatsapp', 'paiement-en-plusieurs-fois', 'paiement-livraison', 'anti-fraude', 'facturation-electronique', 'retours']);
const ORG = { '@type': 'Organization', name: 'Coinvera', url: SITE };
const Ld = ({ j }: { j: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(j).replace(/</g, '\\u003c') }} />;
export function SeoBlock({ path, faq, description, figure = true, data = true }: { path: string; faq?: readonly (readonly string[])[]; description?: string; figure?: boolean; data?: boolean }) {
  const id = imgId(path), im = SEO_IMAGES[id], url = SITE + path, img = `${SITE}/img/seo/${id}.jpg`;
  const ld: object[] = [
    { '@context': 'https://schema.org', '@type': 'WebPage', '@id': url + '#webpage', url, name: im.name, ...(description ? { description } : {}), inLanguage: 'fr', isPartOf: { '@type': 'WebSite', name: 'Coinvera', url: SITE }, primaryImageOfPage: { '@type': 'ImageObject', url: img, width: 1200, height: 630, caption: im.alt }, breadcrumb: { '@id': url + '#breadcrumb' } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: [['Accueil', SITE], [im.name, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ];
  if (PLUGINS.has(id)) ld.push({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: im.name, applicationCategory: 'BusinessApplication', operatingSystem: 'WordPress, WooCommerce', url, image: img, inLanguage: 'fr', publisher: ORG });
  if (faq?.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  return <>{data && ld.map((j, i) => <Ld key={i} j={j} />)}
    {figure && <section className="sec slim seo-sec"><div className="wrap"><figure className="seo-fig"><img src={`/img/seo/${id}.webp`} width={1200} height={630} alt={im.alt} loading="lazy" decoding="async" /><figcaption>{im.caption}</figcaption></figure></div></section>}</>;
}
// Maillage interne : liens descriptifs vers des pages proches (aide les visiteurs et les moteurs à comprendre l'ensemble du site).
export function Related({ path }: { path: string }) {
  const id = imgId(path), rel = SEO_IMAGES[id].related.map(p => ({ p, im: SEO_IMAGES[imgId(p)] })).filter(r => r.p.startsWith('/blog/') ? true : SEO_IMAGES[imgId(r.p)]);
  return <section className="sec slim"><div className="wrap"><nav aria-label="Pages liées" className="seo-rel"><h2>À découvrir aussi</h2><div className="chips">{rel.map(({ p, im }) => <Link className="chip" key={p} href={p} title={im.caption}>{im.name}</Link>)}</div></nav></div></section>;
}
