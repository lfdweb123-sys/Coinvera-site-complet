import { COUNTRIES, DEFAULT_WITHDRAW_FEE_BPS, PLANS, WITHDRAW_MIN } from '../caisse/config';
import { CAISSE_URL } from '../caisse/url';
// Ce que Coinvera AI sait de La caisse (visiteurs et utilisateurs connectés). Formules, pays et minimums sont lus dans le code : ils restent à jour.
// Les marges et les coûts internes ne figurent jamais ici.
export function caisseBlock(withdrawFeeBps: number = DEFAULT_WITHDRAW_FEE_BPS): string {
  const pct = String(withdrawFeeBps / 100).replace('.', ',');
  return `LA CAISSE (${CAISSE_URL}) — produit de Coinvera pour les vendeurs, en particulier ceux qui vendent sur WhatsApp : noter les ventes, encaisser par lien de paiement, suivre les commandes, relancer les impayés, retirer son argent. Elle s'installe sur le téléphone comme une application.
- Démarrer : créer sa boutique sur ${CAISSE_URL}/inscription (on peut se connecter avec le même compte que Coinvera), confirmer son e-mail, choisir une formule. L'activation du compte Coinvera n'est pas nécessaire pour La caisse.
- La caisse a son propre portefeuille en monnaie locale, séparé du solde en dollars du tableau de bord Coinvera. Sa commission et ses règles sont différentes de celles de la passerelle Coinvera.
- Pays : ${COUNTRIES.map(c => c.name).join(', ')}.
- Formules (30 jours, aucune formule gratuite, prix payé en monnaie locale au taux du jour) : ${PLANS.map(p => `${p.name} ${p.usd} $ (${p.inherits ? p.inherits.replace(' :', ' ') : ''}${p.highlights.join(', ')})`).join(' ; ')}.
- Le client paie sans compte : mobile money, carte bancaire, virement (Nigéria), et aussi carte en dollars ou crypto quand ces moyens sont proposés sur la page de paiement.
- Frais : le client paie le montant de la commande plus des frais de service (commission et frais du moyen choisi), affichés avant de payer ; ils varient selon le moyen. Le marchand reçoit dans son portefeuille le montant exact de la commande.
- Retrait depuis l'onglet Portefeuille, vers un compte mobile money (ou bancaire au Nigéria) : minimum ${WITHDRAW_MIN.XOF} FCFA ou ${WITHDRAW_MIN.NGN} NGN, frais de ${pct} % déduits du portefeuille en plus du montant retiré. Un compte de retrait nouveau ou modifié ne sert que 24 heures plus tard.
- Catalogue en ligne : un lien à partager, les clients choisissent, commandent et paient.
- WhatsApp automatique : option à cocher par le marchand, chaque message livré est facturé à part sur son portefeuille ; rien n'est envoyé si le solde ne suffit pas.
- Sécurité : double authentification disponible dans les paramètres de la caisse.
- Pour un problème précis (paiement, retrait, boutique), orienter vers le support avec la référence de la commande.`;
}
