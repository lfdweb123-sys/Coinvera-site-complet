export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.coinvera.me';
export const DOCS = 'https://docs.coinvera.me', STATUS = 'https://status.coinvera.me', API = 'https://api.coinvera.me';
export const HELP = 'https://helpcenter.coinvera.me';
// Réseaux sociaux affichés en bas de page (à droite). Collez simplement l'adresse complète (https://…) entre les guillemets ; aucun réglage d'environnement.
// Tant qu'une adresse est vide (''), l'icône s'affiche quand même et renvoie vers la page Contact.
export const SOCIALS = [
  { id: 'facebook', label: 'Facebook', url: 'https://www.facebook.com/profile.php?id=61595001057207' },
];
