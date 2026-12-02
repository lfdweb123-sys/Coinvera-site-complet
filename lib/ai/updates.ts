import { db } from '../firebase-admin';
// Nouveautés de la plateforme transmises automatiquement à Coinvera AI (compte et visiteurs) : plus besoin de réécrire les prompts à chaque évolution.
// Deux sources fusionnées, les plus récentes d'abord :
//  1. UPDATES ci-dessous : une entrée par nouveauté (date, titre, texte) ajoutée au code avec la fonctionnalité ;
//  2. collection Firestore « kb_updates » : entrées ajoutées par l'administrateur (Admin > Nouveautés IA) sans redéploiement, désactivables.
// Les entrées « public: false » ne sont données qu'à l'assistant du tableau de bord (jamais aux visiteurs).
export type Update = { date: string; title: string; text: string; public?: boolean };
export const UPDATES: Update[] = [
  { date: '2026-11-29', title: 'Vérification anti-robot Cloudflare à la connexion et l’inscription', text: 'Les pages de connexion et d’inscription utilisent Cloudflare Turnstile (une vérification rapide, le plus souvent invisible). Si elle ne s’affiche pas, rechargez la page ou désactivez le bloqueur de contenu.', public: true },
  { date: '2026-11-29', title: 'Paiement par Mobile Money rappelé partout', text: 'Le Mobile Money (et le virement bancaire) est proposé, en plus de la crypto, pour recharger le solde, le crédit cartes et les dépôts Virtuals cards pro, selon votre pays. Cela est rappelé en haut des fenêtres de paiement et sur la page d’accueil et la page Cartes.', public: true },
  { date: '2026-12-02', title: 'Vérification d’identité : brouillon conservé', text: 'Les informations saisies dans le formulaire de vérification d’identité de la carte pro sont gardées pendant 24 h dans votre navigateur : actualisation ou retour sur la page, vous reprenez où vous étiez (les photos de la pièce sont à rajouter). Effacées à l’envoi et à la déconnexion.' },
  { date: '2026-12-02', title: 'Empreinte : actions sensibles, verrouillage et rappel', text: 'Dans Paramètres › Connexion par empreinte : confirmer par empreinte l’affichage des détails de carte, les retraits et le changement d’adresse de retrait ; verrouiller l’application installée (PWA) à chaque ouverture. Après une connexion sur mobile, une proposition d’activer l’empreinte s’affiche (fermable).' },
  { date: '2026-12-02', title: 'Connexion par empreinte', text: 'Sur téléphone (navigateur ou application installée), activez l’empreinte, le visage ou le code de l’appareil dans Paramètres › Connexion par empreinte, puis connectez-vous en un geste depuis la page de connexion. Votre empreinte ne quitte jamais le téléphone ; la double authentification reste demandée si elle est activée.' },
  { date: '2026-12-02', title: 'Vérification d’identité : étape selfie expliquée', text: 'Quand le prestataire demande une vérification complémentaire (selfie), vous ne voyez plus « refusée » : un message clair et le bouton « Terminer la vérification (selfie) » vous guident, avec la possibilité d’obtenir un nouveau lien.' },
  { date: '2026-12-02', title: 'E-mails fiables dans Gmail', text: 'Tous les e-mails sont reconstruits en tableaux à styles intégrés : détails empilés (libellé puis valeur), bouton et code robustes, adresses longues coupées proprement. Ils restent lisibles même quand Gmail ignore l’adaptation mobile.' },
  { date: '2026-12-02', title: 'Un seul compte, plusieurs connexions', text: 'Dans Paramètres › Mot de passe, si votre compte a été créé avec Google ou GitHub, vous pouvez ajouter la connexion par e-mail et mot de passe sur le même compte (code reçu par e-mail). La liste « Méthodes de connexion » montre ce qui est lié.' },
  { date: '2026-12-01', title: 'En-tête fixe à la connexion', text: 'Sur les pages de connexion et d’inscription, le logo et son en-tête restent visibles en haut pendant le défilement.' },
  { date: '2026-12-01', title: 'Pages publiques mieux adaptées au mobile', text: 'Tarifs : tableau d’exemple lisible ; Couverture : pays sur deux colonnes ; pied de page en deux colonnes, beaucoup plus court sur téléphone.' },
  { date: '2026-12-01', title: 'Accueil plus lisible sur mobile', text: 'Cartes du bandeau entièrement visibles, schéma « Fonctionnement » en colonne lisible, image du bandeau final qui ne gêne plus le texte et bande de paiement plus compacte.' },
  { date: '2026-12-01', title: 'Messages de cartes moins envahissants', text: 'L’avertissement des 3 paiements refusés et le bandeau de réserve de sécurité se ferment d’un clic (le premier réapparaît après 7 jours, le second à la prochaine visite) ; le bandeau de réserve n’apparaît que si vous avez une carte pro.' },
  { date: '2026-12-01', title: 'Détails des cartes virtuelles standard', text: 'Le numéro, l’expiration et le CVV s’affichent désormais directement sur la carte quand vous cliquez sur « Afficher la carte » (avec boutons Copier), et la date d’expiration est toujours visible dans « Gérer ».' },
  { date: '2026-11-30', title: 'Carte gelée dès le premier paiement refusé', text: 'Si un paiement est refusé faute de fonds, la carte pro est gelée automatiquement (sans perte d’argent) pour éviter les frais des refus suivants. Dégelez-la depuis Mes cartes puis rechargez-la avant tout nouveau paiement.', public: true },
  { date: '2026-11-30', title: 'Réserve de sécurité des cartes pro', text: 'Pour éviter que les frais d’un paiement refusé ne rendent votre solde négatif, les détails d’une carte pro ne s’affichent que si votre solde Coinvera couvre 3,00 $ (deux frais de refus). Sinon les détails sont masqués et les cartes sans fonds sont gelées sans perte d’argent, puis dégelées seules après recharge. Un solde négatif est relancé à J+1, J+3 et J+7 : les cartes restent gelées, jamais fermées, jusqu’à la régularisation.', public: true },
  { date: '2026-11-29', title: 'Relevé de carte et avertissement des 3 refus', text: 'Dans le détail d’une carte (pro ou standard), les boutons « Télécharger le relevé » (PDF complet) et « Voir les transactions » sont disponibles. Rappel affiché sur toutes les pages cartes : 3 paiements refusés ferment définitivement la carte, il faut alors en acheter une autre ; gelez la carte si le solde est insuffisant ou rechargez-la avant de payer.', public: true },
  { date: '2026-11-29', title: 'E-mails adaptés au mobile et notifications défilables', text: 'Les e-mails Coinvera s’affichent correctement sur téléphone (marges réduites, détails lisibles, bouton pleine largeur). La liste du popup de notifications se fait défiler quand elle est longue.', public: true },
  { date: '2026-11-27', title: 'Alertes automatiques en cas de problème', text: 'Si une page plante ou si une erreur serveur survient, l’équipe Coinvera et le support sont prévenus automatiquement par e-mail. Vous pouvez réessayer, et écrire au support via la page Contact si le problème persiste.', public: true },
  { date: '2026-11-27', title: 'Recharge du solde par Mobile Money', text: 'Balances > « Recharger mon solde » : en plus de la crypto, paiement par Mobile Money ou virement (FeexPay). Le montant demandé est ajouté au solde disponible ; limite de 2 000 000 FCFA par transaction.', public: true },
  { date: '2026-11-27', title: 'Menu Produits et retour après connexion', text: 'Le site a un menu « Produits » (Numéros WhatsApp et Telegram, ProxNum, eSIM). Après une déconnexion, la reconnexion ramène à la page où l’on était. Le thème Clair/Système/Sombre se choisit dans le menu du profil.', public: true },
  { date: '2026-11-26', title: 'Page Mes cartes', text: 'Toutes les cartes (standard et Virtuals cards pro) s’affichent en cartes, dans deux sections, avec Afficher la carte, Recharger, Geler/Dégeler et Gérer. Le titulaire d’une carte pro est celui renvoyé par l’émetteur.' },
  { date: '2026-11-26', title: 'Recharge du solde en crypto et retraits à valider', text: 'Balances > « Recharger mon solde » : montant de 5 à 10 000 $, adresse de la plateforme, montant exact unique valable 60 minutes, paiements tardifs crédités jusqu’à 7 jours. Les retraits vers une adresse peuvent être validés manuellement (statut « À valider »).' },
  { date: '2026-11-25', title: 'Mobile Money pour les cartes', text: 'Achat et recharge des cartes standard et Pro par Mobile Money ou virement (FCFA, Naira) ; crédit réservé aux cartes. Dépôts crypto Pro tardifs crédités pendant 7 jours.', public: true },
];
const TTL = 5 * 60_000; let cache: { at: number; rows: Update[] } | null = null;
const fresh = (u: Partial<Update>): u is Update => typeof u.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(u.date) && typeof u.title === 'string' && !!u.title.trim() && typeof u.text === 'string' && !!u.text.trim();
/** Nouveautés fusionnées (code + admin), les plus récentes d'abord. Mises en cache 5 minutes ; une panne Firestore laisse seulement les entrées du code. */
export async function recentUpdates(limit = 20, now = Date.now()): Promise<Update[]> {
  if (!cache || now - cache.at > TTL) {
    let extra: Update[] = [];
    try { extra = (await db.collection('kb_updates').where('active', '==', true).limit(100).get()).docs.map(d => d.data() as Partial<Update>).filter(fresh).map(u => ({ date: u.date, title: u.title.trim().slice(0, 120), text: u.text.trim().slice(0, 600), public: u.public === true })); } catch { /* source admin indisponible */ }
    cache = { at: now, rows: [...extra, ...UPDATES].sort((a, b) => b.date.localeCompare(a.date)) };
  }
  return cache.rows.slice(0, limit);
}
export const resetUpdatesCache = () => { cache = null; };
/** Bloc de texte à placer dans un prompt système. */
export async function updatesBlock(audience: 'account' | 'visitor'): Promise<string> {
  const rows = (await recentUpdates(25)).filter(u => audience === 'account' || u.public);
  if (!rows.length) return '';
  return `NOUVEAUTÉS RÉCENTES (les plus récentes d'abord ; elles priment sur la base d'aide en cas de différence ; ne cite jamais une date ou un détail qui n'est pas écrit ici)\n${rows.map(u => `- [${u.date}] ${u.title} : ${u.text}`).join('\n')}`;
}
