import { seo } from '@/lib/seo';
import Link from 'next/link';
import { Globe, Wallet, History } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
import { SERVICES } from '@/lib/services-list';
const description = 'Services internationaux Coinvera : cartes cadeaux, TV, crypto, création d’entreprise, appels traduits, VPN et IP fixes, payés avec votre solde.';
export const metadata = seo({ title: 'Services internationaux', description, path: '/services', keywords: ['services internationaux', 'paiement en ligne Afrique', 'services en ligne Coinvera'] });
export default function Services() {
  return <ProductPage path="/services" description={description} eyebrow="Services internationaux" title="Des services du monde entier, un seul solde" sub="Choisissez un service, voyez le prix, payez avec votre solde Coinvera et suivez tout depuis votre compte."
    blocks={[[Globe, 'Sans frontières', 'Des services utiles depuis l’Afrique et ailleurs.'], [Wallet, 'Un seul solde', 'Le même portefeuille pour chaque service.'], [History, 'Tout suivre', 'Commandes, abonnements et transactions réunis.']]}
    stepsTitle="En 4 étapes" steps={[['Créez votre compte', 'Gratuit et rapide.'], ['Alimentez votre solde', 'Une fois pour tous les services.'], ['Choisissez', 'Le prix s’affiche avant de payer.'], ['Suivez', 'Depuis votre espace.']]}
    extra={<section className="sec"><div className="wrap"><div className="g3">{SERVICES.map(s => <Link key={s.id} href={s.public} className="card feat" style={{ color: 'inherit' }}><h2 style={{ fontSize: 20 }}>{s.title}</h2><p>{s.text}</p></Link>)}</div></div></section>}
    pointsTitle="Ce qu’il faut savoir" points={['Chaque service a ses conditions, affichées avant le paiement.', 'La disponibilité dépend du pays et du service.', 'Vos commandes ne sont visibles que par vous.']}
    faq={[['Comment payer ?', 'Avec votre solde Coinvera.'], ['Où voir mes achats ?', 'Dans votre espace, rubrique Services internationaux.'], ['Tous les services sont-ils disponibles partout ?', 'Non, cela dépend du pays ; l’offre affichée est celle réellement disponible.']]}
    cta={{ title: 'Prêt à commencer ?', text: 'Créez votre compte et découvrez les services.', href: '/dashboard/services', label: 'Voir les services' }} />;
}
