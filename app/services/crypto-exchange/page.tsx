import { seo } from '@/lib/seo';
import { Repeat, Eye, History } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : achetez ou vendez des cryptomonnaies avec Transak depuis votre compte et suivez chaque ordre.';
export const metadata = seo({ title: 'Acheter et vendre des cryptos', description, path: '/services/crypto-exchange', keywords: ['acheter des cryptomonnaies', 'vendre des cryptomonnaies', 'crypto en monnaie locale'] });
export default function CryptoExchange() {
  return <ProductPage path="/services/crypto-exchange" description={description} eyebrow="Échange crypto" title="Achetez et vendez des cryptos" sub="Ouvrez l’échange depuis votre compte : le taux et les frais sont affichés par Transak avant que vous confirmiez."
    blocks={[[Repeat, 'Achat et vente', 'Selon les monnaies et les moyens de paiement disponibles dans votre pays.'], [Eye, 'Frais visibles', 'Taux, frais et montant reçu sont affichés avant de confirmer.'], [History, 'Suivi', 'Chaque ordre et son état sont dans votre historique.']]}
    stepsTitle="En 4 étapes" steps={[['Connectez-vous', 'Ouvrez « Échange crypto ».'], ['Choisissez', 'Acheter ou vendre.'], ['Vérifiez', 'Taux, frais et identité chez Transak.'], ['Suivez', 'L’état de l’ordre dans votre compte.']]}
    pointsTitle="Ce qu’il faut savoir" points={['L’échange est réalisé par Transak, qui peut demander une vérification d’identité.', 'La disponibilité dépend de votre pays.', 'Votre solde Coinvera n’est pas utilisé.', 'Le prix des cryptomonnaies varie et une transaction envoyée ne s’annule pas.']}
    faq={[['Qui réalise l’échange ?', 'Transak.'], ['Où vois-je les frais ?', 'Sur la page de Transak, avant de confirmer.'], ['Pourquoi me demande-t-on une pièce d’identité ?', 'La vérification d’identité est exigée par Transak selon le pays et le montant.']]}
    cta={{ title: 'Prêt à échanger ?', text: 'Créez votre compte et ouvrez l’échange.', href: '/dashboard/services/exchange', label: 'Ouvrir l’échange' }} />;
}
