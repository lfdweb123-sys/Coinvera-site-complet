import { seo } from '@/lib/seo';
import { Tv, Calculator, History } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : payez un abonnement TV ou une carte prépayée TV et streaming avec votre solde, avec le détail du prix avant de payer.';
export const metadata = seo({ title: 'Réabonnement TV en ligne', description, path: '/services/tv-streaming', keywords: ['réabonnement TV en ligne', 'payer DStv en ligne', 'payer GOtv en ligne', 'carte prépayée streaming'] });
export default function TvStreaming() {
  return <ProductPage path="/services/tv-streaming" description={description} eyebrow="TV et streaming" title="Réabonnez votre TV en ligne" sub="Choisissez le pays et l’offre, voyez le prix détaillé, payez avec votre solde Coinvera."
    blocks={[[Tv, 'Offres du pays', 'Seules les offres réellement disponibles pour le pays choisi sont affichées.'], [Calculator, 'Prix détaillé', 'Prix du service, frais, taux de change et total sont affichés avant de payer.'], [History, 'Suivi et reçu', 'Chaque commande garde son état, avec un reçu téléchargeable quand elle est réussie.']]}
    stepsTitle="Payer en 4 étapes" steps={[['Choisissez le pays', 'Puis l’opérateur ou la carte.'], ['Saisissez le numéro', 'Numéro d’abonné ou de carte à puce, vérifié quand l’opérateur le permet.'], ['Relisez', 'Offre, montant, frais et solde restant.'], ['Payez', 'Le montant est pris sur votre solde Coinvera.']]}
    pointsTitle="Ce qu’il faut savoir" points={['Les opérateurs et les bouquets dépendent du pays.', 'Une carte cadeau n’est valable que pour un compte du pays de la carte et ne renouvelle pas un abonnement à elle seule.', 'Une commande refusée n’est pas facturée.', 'Vérifiez le numéro d’abonné : un paiement réussi ne peut pas être annulé.']}
    faq={[['Comment payer ?', 'Avec le solde de votre compte Coinvera.'], ['Que se passe-t-il si la commande échoue ?', 'Le montant réservé revient sur votre solde.'], ['Et si le résultat n’est pas connu tout de suite ?', 'La commande reste en cours et son état est relu jusqu’à confirmation.'], ['Où trouver mon reçu ?', 'Dans « Mes commandes », une fois la commande réussie.']]}
    cta={{ title: 'Prêt à vous réabonner ?', text: 'Créez votre compte et choisissez votre offre.', href: '/dashboard/services/tv', label: 'Voir les offres TV' }} />;
}
