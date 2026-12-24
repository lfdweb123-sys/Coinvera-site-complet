import CardPage, { type Block } from '@/components/CardPage';
import { seo } from '@/lib/seo';
export const metadata = seo({ title: 'Sécurité des paiements et des comptes', description: 'Comment Coinvera protège vos paiements : API signée HMAC-SHA256, double authentification TOTP, registre en partie double, webhooks signés et HTTPS.', path: '/securite', keywords: ['sécurité Coinvera', 'API signée HMAC-SHA256', 'double authentification TOTP', 'registre en partie double'] });
const blocks: Block[] = [
  { h: 'Votre compte', ul: ['Double authentification par application (TOTP).', 'Adresse e-mail vérifiée.', 'Déconnexion automatique après inactivité.'] },
  { h: 'L’API et les webhooks', ul: ['Chaque requête est signée en HMAC-SHA256, avec horodatage et nonce unique contre le rejeu.', 'Clés de test et de production séparées, révocables à tout moment.', 'Les notifications envoyées à votre site sont signées : vérifiez la signature avant de livrer.'] },
  { h: 'L’argent', ul: ['Registre comptable en partie double, distinct pour chaque marchand.', 'Aucun crédit sur un simple retour de navigateur : le paiement est confirmé à la source.', 'Solde, limites et adresse sont contrôlés avant chaque retrait.'] },
  { h: 'Les données de carte', p: ['Les paiements sont saisis sur la page d’un prestataire de paiement partenaire. Coinvera LLC ne conserve ni les numéros de carte complets ni les codes de sécurité.'] },
  { h: 'Ce qui dépend de vous', ul: ['Activez la double authentification.', 'Ne communiquez jamais un code de vérification.', 'Vérifiez l’adresse et le réseau avant un retrait : un envoi est irréversible.'] },
  { h: 'Signaler un problème', p: ['Écrivez à support@coinvera.me en décrivant ce que vous avez observé. Aucun système n’est parfaitement sûr.'] },
];
export default function P() {
  return <CardPage service={false} path="/securite" name="Sécurité" eyebrow="Sécurité" title="Sécurité de vos paiements" sub="Les mesures en place sur Coinvera, et les bons réflexes de votre côté." blocks={blocks} links={[['/status', 'État des services'], ['/privacy', 'Confidentialité'], ['/terms', 'Conditions d’utilisation'], ['/docs', 'Documentation API'], ['/a-propos', 'À propos']]} />;
}
