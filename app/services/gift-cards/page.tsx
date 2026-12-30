import { seo } from '@/lib/seo';
import { Gift, Calculator, KeyRound } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : achetez des cartes cadeaux par pays avec votre solde, voyez le prix détaillé avant de payer et retrouvez le code dans votre compte.';
export const metadata = seo({ title: 'Cartes cadeaux en ligne', description, path: '/services/gift-cards', keywords: ['acheter une carte cadeau en ligne', 'carte cadeau Netflix', 'carte cadeau Afrique'] });
export default function GiftCards() {
  return <ProductPage path="/services/gift-cards" description={description} eyebrow="Cartes cadeaux" title="Achetez des cartes cadeaux en ligne" sub="Choisissez le pays, la carte et le montant, payez avec votre solde et copiez le code depuis votre compte."
    blocks={[[Gift, 'Par pays', 'Les cartes proposées sont celles disponibles pour le pays choisi.'], [Calculator, 'Prix détaillé', 'Frais, taux de change et total sont affichés avant de payer.'], [KeyRound, 'Code privé', 'Le code n’est visible que par vous, depuis votre compte.']]}
    stepsTitle="Acheter en 4 étapes" steps={[['Choisissez le pays', 'Il doit correspondre au compte qui recevra la carte.'], ['Choisissez la carte', 'Puis son montant.'], ['Payez', 'Avec votre solde Coinvera.'], ['Copiez le code', 'Dans « Mes commandes ».']]}
    pointsTitle="Ce qu’il faut savoir" points={['Une carte est en général limitée au pays indiqué.', 'Un code livré ne peut pas être repris ni remboursé.', 'Une commande refusée n’est pas facturée.', 'Ne partagez jamais un code avec un inconnu.']}
    faq={[['Où est mon code ?', 'Dans « Mes commandes », avec le bouton « Voir le code ».'], ['Une carte Netflix renouvelle-t-elle mon abonnement ?', 'Elle crédite un compte Netflix du même pays ; le renouvellement dépend ensuite de ce compte.'], ['Et si le code tarde ?', 'La commande reste « livraison en attente » jusqu’à son arrivée.'], ['Comment payer ?', 'Avec le solde de votre compte Coinvera.']]}
    cta={{ title: 'Choisissez votre carte', text: 'Créez votre compte puis parcourez le catalogue de votre pays.', href: '/dashboard/services/gift-cards', label: 'Voir les cartes' }} />;
}
