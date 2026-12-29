// Messages affichés (jamais de nom de fournisseur ni de code technique).
export const HOSTING_ERR: Record<string, string> = {
  hosting_unavailable: 'Le service est momentanément indisponible.',
  invalid_domain: 'Nom de domaine invalide.',
  domain_unavailable: 'Ce domaine n’est pas disponible.',
  contact_refused: 'Les coordonnées du titulaire ont été refusées pour cette extension. Vérifiez-les ou choisissez une autre extension.',
  renewal_manual: 'Ce renouvellement doit être fait par le support.',
  plan_unavailable: 'Cette offre n’est plus proposée.',
  plan_not_ready: 'Cette offre n’est pas encore activée.',
  domain_not_verified: 'Prouvez d’abord que ce domaine vous appartient avec l’enregistrement TXT indiqué.',
  domain_pending_verification: 'Le domaine est encore en cours de vérification. Réessayez un peu plus tard.',
  domain_in_use: 'Une offre e-mail existe déjà pour ce domaine.',
  mail_refused: 'La demande a été refusée : vérifiez l’adresse, le mot de passe (8 caractères au moins, lettres et chiffres) et les limites de votre offre.',
  dns_refused: 'Cet enregistrement DNS a été refusé. Vérifiez le type, le nom et la valeur.',
};
