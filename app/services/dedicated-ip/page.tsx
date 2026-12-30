import { seo } from '@/lib/seo';
import { Network, MapPin, CalendarClock } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : louez une adresse IP fixe ISP dédiée, choisissez le pays et la durée et payez avec votre solde.';
export const metadata = seo({ title: 'IP fixe dédiée (ISP)', description, path: '/services/dedicated-ip', keywords: ['IP dédiée', 'IP fixe ISP', 'proxy résidentiel statique'] });
export default function DedicatedIp() {
  return <ProductPage path="/services/dedicated-ip" description={description} eyebrow="IP fixe" title="Louez une IP fixe dédiée" sub="Une adresse IP de fournisseur d’accès réservée à vous seul, dans le pays disponible de votre choix."
    blocks={[[Network, 'Dédiée', 'L’adresse n’est pas partagée avec d’autres clients.'], [MapPin, 'Pays disponibles', 'Seules les régions en stock sont proposées.'], [CalendarClock, 'Durée au choix', 'Les durées et les prix sont affichés avant de payer.']]}
    stepsTitle="En 4 étapes" steps={[['Choisissez la région', 'Et la durée.'], ['Indiquez l’usage', 'Quand l’offre le demande.'], ['Payez', 'Avec votre solde Coinvera.'], ['Configurez', 'Avec les accès affichés dans votre compte.']]}
    pointsTitle="Ce qu’il faut savoir" points={['C’est un proxy ISP à adresse fixe, et non un VPN.', 'Renouvelez avant l’expiration : une adresse expirée n’est plus récupérable.', 'Fraude, spam et attaques sont interdits.', 'Une commande refusée n’est pas facturée.']}
    faq={[['Est-ce un VPN ?', 'Non. C’est un proxy avec une adresse IP fixe.'], ['L’adresse est-elle partagée ?', 'Non, elle est dédiée à un seul client.'], ['Puis-je la garder ?', 'Oui, en renouvelant avant l’expiration.']]}
    cta={{ title: 'Choisissez votre adresse', text: 'Créez votre compte et voyez les régions disponibles.', href: '/dashboard/services/dedicated-ip', label: 'Voir les adresses' }} />;
}
