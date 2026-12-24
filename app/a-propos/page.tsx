import CardPage, { type Block } from '@/components/CardPage';
import { seo } from '@/lib/seo';
import { getSettings } from '@/lib/settings';
export const metadata = seo({ title: 'À propos : paiements crypto sans KYC', description: 'Qui est Coinvera : la plateforme de Coinvera LLC pour encaisser par carte, retirer en crypto, utiliser des cartes virtuelles, des numéros virtuels et des eSIM.', path: '/a-propos', keywords: ['à propos de Coinvera', 'Coinvera LLC', 'qu’est-ce que Coinvera'] });
export const dynamic = 'force-dynamic';
export default async function P() {
  const s = await getSettings(); const pct = String((s.processingFeeBps + s.platformFeeBps) / 100).replace('.', ',');
  const blocks: Block[] = [
    { h: 'Ce qu’est Coinvera', p: ['Coinvera est une plateforme en ligne exploitée par Coinvera LLC. Elle permet aux marchands et aux indépendants d’accepter des paiements par carte Visa et Mastercard, de suivre leur solde et de le retirer en cryptomonnaie. Coinvera LLC n’est pas une banque, ne reçoit pas de dépôts du public et ne fournit pas de conseil en investissement.'] },
    { h: 'Nos services', sub: [['Encaissement et retraits', `Page de paiement, API REST, webhooks et plugins WordPress. Commission de ${pct} % par paiement réussi, activation unique de ${s.apiActivationUsd} $ après ${s.freeTrials} essais en mode test.`], ['La caisse', 'Commandes, liens de paiement et portefeuille pour les personnes qui vendent sur WhatsApp.'], ['Cartes virtuelles', 'Cartes Visa et Mastercard rechargeables pour payer en ligne.'], ['Numéros virtuels et eSIM', 'Réception de codes SMS de vérification et forfaits data de voyage.']] },
    { h: 'Comment fonctionne un encaissement', steps: [['Le client paie', 'Sur une page sécurisée opérée par un prestataire de paiement partenaire.'], ['Le paiement est vérifié', 'Le solde n’est crédité qu’après confirmation réelle.'], ['Le marchand retire', `Manuellement ou automatiquement, à partir de ${s.minWithdrawalUsd} $.`]] },
    { h: 'Sécurité', ul: ['Requêtes d’API signées (HMAC-SHA256), horodatées et protégées contre le rejeu.', 'Double authentification disponible.', 'Numéros de carte complets et codes de sécurité jamais conservés par Coinvera LLC.'] },
    { h: 'Où nous sommes utilisés', p: ['Le service est accessible en ligne, avec une attention particulière à l’Afrique. Sa disponibilité reste soumise aux lois applicables, aux programmes de sanctions et aux règles de nos partenaires.'] },
    { h: 'Nous contacter', p: ['Par e-mail à support@coinvera.me ou depuis la page Contact.'] },
  ];
  return <CardPage service={false} path="/a-propos" name="À propos de Coinvera" eyebrow="Entreprise" title="À propos de Coinvera" sub="La plateforme de paiement de Coinvera LLC, en quelques mots clairs." blocks={blocks}
    links={[['/features', 'Fonctionnalités'], ['/pricing', 'Tarifs'], ['/couverture', 'Couverture'], ['/carte-bancaire-virtuelle-afrique', 'Carte virtuelle en Afrique'], ['/helpcenter', 'Questions fréquentes'], ['/contact', 'Contact'], ['/terms', 'Conditions d’utilisation']]} />;
}
