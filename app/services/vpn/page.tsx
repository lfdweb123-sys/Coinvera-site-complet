import { seo } from '@/lib/seo';
import { Shield, CalendarClock, KeyRound } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : achetez un abonnement VPN de 1, 3, 6 ou 12 mois avec votre solde et retrouvez vos accès dans votre compte.';
export const metadata = seo({ title: 'Abonnement VPN en ligne', description, path: '/services/vpn', keywords: ['acheter un VPN', 'abonnement VPN', 'VPN Afrique'] });
export default function Vpn() {
  return <ProductPage path="/services/vpn" description={description} eyebrow="VPN" title="Prenez un abonnement VPN" sub="Choisissez la durée, payez avec votre solde Coinvera et retrouvez vos identifiants dans votre compte."
    blocks={[[Shield, 'Connexion protégée', 'Votre trafic passe par un tunnel chiffré via le serveur choisi.'], [CalendarClock, 'Quatre durées', '1, 3, 6 ou 12 mois, avec un rappel avant l’expiration.'], [KeyRound, 'Accès privés', 'Identifiant et mot de passe visibles seulement par vous.']]}
    stepsTitle="Démarrer en 4 étapes" steps={[['Choisissez la durée', 'Le prix est affiché avant de payer.'], ['Payez', 'Avec votre solde Coinvera.'], ['Installez l’application', 'Le lien est donné dans vos accès.'], ['Connectez-vous', 'Avec votre identifiant.']]}
    pointsTitle="Ce qu’il faut savoir" points={['L’abonnement ne se renouvelle pas tout seul : vous le renouvelez quand vous le voulez.', 'À l’expiration, l’accès est suspendu.', 'Une commande refusée n’est pas facturée.', 'L’usage doit respecter la loi de votre pays.']}
    faq={[['Où sont mes identifiants ?', 'Dans « Mes abonnements ».'], ['Puis-je changer mon mot de passe ?', 'Oui, depuis « Mes abonnements ».'], ['Que se passe-t-il à l’expiration ?', 'L’accès est suspendu jusqu’au renouvellement.']]}
    cta={{ title: 'Prêt à vous connecter ?', text: 'Créez votre compte et choisissez votre durée.', href: '/dashboard/services/vpn', label: 'Voir les abonnements' }} />;
}
