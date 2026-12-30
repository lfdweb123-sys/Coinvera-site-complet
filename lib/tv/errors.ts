// Messages affichés pour les services TV et cartes cadeaux (jamais de code technique ni de nom de fournisseur).
export const TV_ERR: Record<string, string> = {
  tv_disabled: 'Ce service n’est pas encore activé.',
  tv_unavailable: 'Le service est momentanément indisponible. Réessayez dans un instant. Vous n’avez pas été débité.',
  tv_offer_unavailable: 'Cette offre n’est plus disponible. Choisissez-en une autre.',
  tv_amount_invalid: 'Ce montant n’est pas proposé pour cette offre.',
  tv_subscriber_invalid: 'Numéro d’abonné ou de carte invalide : vérifiez-le.',
  tv_validation_required: 'Vérifiez d’abord le numéro d’abonné.',
  tv_country_confirm: 'Confirmez que le pays de la carte correspond au pays du compte.',
  tv_code_unavailable: 'Le code n’est pas encore disponible. Réessayez dans quelques minutes.',
  tv_receipt_unavailable: 'Le reçu est disponible une fois la commande réussie.',
};
