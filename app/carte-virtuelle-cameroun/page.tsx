import CardPage, { CARD_LINKS, type Block } from '@/components/CardPage';
import { momoLive, operators } from '@/lib/card-geo';
import { seo } from '@/lib/seo';
export const metadata = seo({ title: 'Carte bancaire virtuelle au Cameroun', description: 'Carte virtuelle au Cameroun : quels moyens de recharge sont réellement proposés, comment payer en USDT, et ce qu’il faut vérifier avant de commander.', path: '/carte-virtuelle-cameroun', image: '/cartes', keywords: ['carte bancaire virtuelle Cameroun', 'carte Visa virtuelle Cameroun'] });
export const dynamic = 'force-dynamic';
export default async function P() {
  const momo = (await momoLive()) && operators('CM').length > 0;
  const blocks: Block[] = [
    { h: 'Comment recharger depuis le Cameroun', p: [momo ? 'Les moyens Mobile Money proposés pour le Cameroun sont affichés à l’écran de paiement, ainsi que la crypto (USDT).' : 'À ce jour, nous ne proposons pas de recharge par Mobile Money en francs CFA (XAF) pour le Cameroun. Le paiement d’une carte se fait en crypto (USDT), ou depuis votre solde Coinvera si vous vendez en ligne.'] },
    { h: 'Payer en USDT sans se tromper', steps: [['Choisissez le réseau', 'TRC20 ou BEP20, celui affiché sur l’écran de paiement.'], ['Envoyez le montant exact', 'Tenez compte des frais prélevés par votre portefeuille ou votre plateforme d’échange : le montant reçu doit correspondre.'], ['Attendez la confirmation', 'La carte est créée ou rechargée après confirmation sur le réseau.']], p: ['Un envoi de cryptomonnaie est irréversible et la valeur des cryptomonnaies peut varier. Renseignez-vous sur la réglementation qui s’applique à vous.'] },
    { h: 'À vérifier avant de commander', ul: ['Avec KYC, la vérification d’identité détermine si votre dossier est accepté ; une carte sans KYC existe aussi, plus chère et renouvelée chaque année.', 'Le service que vous voulez payer doit accepter les cartes prépayées.', 'Le total et les frais sont affichés avant confirmation.'] },
  ];
  return <CardPage path="/carte-virtuelle-cameroun" name="Carte bancaire virtuelle au Cameroun" eyebrow="Cameroun" title="Carte bancaire virtuelle au Cameroun" sub="Ce qui est disponible aujourd’hui pour payer en ligne avec une carte virtuelle depuis le Cameroun." blocks={blocks}
    faq={[['Puis-je payer par MTN MoMo ou Orange Money Cameroun ?', momo ? 'Consultez l’écran de paiement : il affiche les moyens disponibles.' : 'Pas pour le moment sur Coinvera. Le paiement se fait en USDT ou depuis votre solde Coinvera.'], ['Vendeurs : puis-je alimenter ma carte avec mes ventes ?', 'Oui. Le solde issu de vos encaissements peut servir à créer ou recharger une carte.']]}
    links={[CARD_LINKS[0], ['/cartes', 'Les cartes Coinvera'], ['/blog/usdt-trc20-ou-bep20', 'USDT : TRC20 ou BEP20'], ['/pricing', 'Tarifs d’encaissement'], ['/contact', 'Contacter le support']]} />;
}
