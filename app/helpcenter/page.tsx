import Link from 'next/link';
import { SeoBlock, Related } from '@/components/SeoBlock';
import { seo } from '@/lib/seo';
import { Header, Footer } from '@/components/Site';
import { SITE } from '@/lib/site';
import PageHero from '@/components/PageHero';
import HelpCenter from '@/components/HelpCenter';
import { ARTICLES, fillHelp, helpVars } from '@/lib/help';
import { getSettings } from '@/lib/settings';
import { scarabSettings } from '@/lib/scarab/settings';
export const metadata = seo({ title: 'Centre d’aide', description: 'Toutes les réponses sur Coinvera : création de compte, paiements par carte, retraits USDT, cartes virtuelles, API, webhooks, plugins WordPress, numéros, eSIM et dépannage.', path: '/helpcenter', keywords: ['aide Coinvera', 'FAQ paiement par carte', 'comment retirer en USDT', 'activer son compte', 'aide carte virtuelle', 'support API de paiement', 'aide plugin WooCommerce'] });
export const dynamic = 'force-dynamic';   // les chiffres (commission, frais, limites) sont lus dans les réglages à chaque affichage
export default async function P() {
  const [s, sc] = await Promise.all([getSettings(), scarabSettings().catch(() => ({ billingAddress: '' }))]);
  const articles = fillHelp(ARTICLES, helpVars(s, String(sc.billingAddress ?? '')));
  const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: 'fr', mainEntity: articles.map(a => ({ '@type': 'Question', name: a.q, acceptedAnswer: { '@type': 'Answer', text: a.a } })) };
  return <><Header base={SITE} /><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
    <PageHero v={0} eyebrow="Centre d’aide" title="Comment pouvons-nous vous aider ?" sub={`${articles.length} réponses aux questions les plus fréquentes : compte, paiements, retraits, cartes, API, plugins et dépannage.`} /><SeoBlock path="/helpcenter" />
    <main className="sec" style={{ paddingTop: 0 }}><div className="wrap"><HelpCenter articles={articles} /><div className="card" style={{ marginTop: 40, textAlign: 'center' }}><h3 style={{ fontSize: 22 }}>Vous ne trouvez pas votre réponse ?</h3><p className="mut" style={{ margin: '8px 0 16px' }}>Écrivez-nous : plus vous donnez de détails (date, montant, identifiant de l’opération), plus nous pouvons vous aider vite.</p><Link className="btn p lg" href="https://www.coinvera.me/contact">Contacter le support</Link></div></div></main><Footer base={SITE} /></>;
}
