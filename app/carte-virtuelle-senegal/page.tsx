import CardPage, { CARD_LINKS, type Block } from '@/components/CardPage';
import { momoLive } from '@/lib/card-geo';
import { seo } from '@/lib/seo';
export const metadata = seo({ title: 'Carte bancaire virtuelle au Sénégal', description: 'Carte virtuelle au Sénégal pour abonnements et achats en ligne : recharge par Orange Money, Wave ou Free Money selon disponibilité, et contrôle de votre budget.', path: '/carte-virtuelle-senegal', image: '/cartes', keywords: ['carte bancaire virtuelle Sénégal', 'carte Visa virtuelle Sénégal', 'carte virtuelle Dakar'] });
export const dynamic = 'force-dynamic';
export default async function P() {
  const live = await momoLive();
  const blocks: Block[] = [
    { h: 'Garder la main sur votre budget', p: ['Une carte virtuelle prépayée limite la dépense à ce que vous y avez placé. C’est utile au Sénégal pour payer un service étranger sans exposer l’argent de votre compte principal.'], sub: [['Geler entre deux achats', 'Un clic bloque la carte ; un autre la réactive avant votre prochain paiement. Une tentative sur une carte gelée compte comme un refus, qui peut être facturé.'], ['Fermer quand vous avez fini', 'À partir de 24 heures après sa création, la carte peut être fermée et le solde restant revient sur votre solde Coinvera, moins les frais de fermeture éventuels.']] },
    { h: 'Payer la recharge depuis Dakar, Thiès ou Saint-Louis', p: [live ? 'Orange Money, Wave et Free Money sont proposés, avec un montant en FCFA affiché avant validation. Une page de votre opérateur peut s’ouvrir pour confirmer le paiement. La crypto (USDT) reste possible.' : 'Le paiement en crypto (USDT) est proposé. Les portefeuilles mobiles apparaissent à l’écran de paiement lorsqu’ils sont activés.'] },
    { h: 'Commencer', steps: [['Compte', 'Inscription gratuite et e-mail confirmé.'], ['Avec ou sans KYC', 'Avec une pièce d’identité valide, ou sans, pour une carte plus chère renouvelée chaque année.'], ['Carte', 'Choisissez le montant, contrôlez le total, payez.']] },
  ];
  return <CardPage path="/carte-virtuelle-senegal" name="Carte bancaire virtuelle au Sénégal" eyebrow="Sénégal" title="Carte bancaire virtuelle au Sénégal" sub="Payez vos abonnements et achats en ligne avec une carte que vous rechargez et gelez quand vous voulez." blocks={blocks}
    faq={[['Comment éviter qu’un abonnement vide ma carte ?', 'La carte ne peut pas dépenser plus que son solde. Annulez d’abord l’abonnement chez le commerçant, puis gelez ou fermez la carte.'], ['Puis-je avoir une carte sans vérification d’identité ?', 'Oui. La Virtuals cards standard existe sans KYC, à un coût nettement plus élevé et avec renouvellement annuel ; la Virtuals cards pro exige la vérification. Le compte Coinvera lui-même s’ouvre sans vérification.'], ['Le code de vérification d’un achat arrive où ?', 'Lorsqu’un code est demandé, choisissez « E-mail » si le commerçant le propose : vous le recevez par e-mail et dans les notifications de votre compte.']]}
    links={[CARD_LINKS[0], CARD_LINKS[1], CARD_LINKS[2], ['/cartes', 'Les cartes Coinvera'], ['/blog/carte-virtuelle-guide', 'Le guide des cartes virtuelles'], ['/helpcenter', 'Centre d’aide']]} />;
}
