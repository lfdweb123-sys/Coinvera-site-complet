// Messages des transferts internationaux (sûr côté client : aucune dépendance serveur, aucun nom de prestataire).
export const TRANSFER_ERR: Record<string, string> = {
  transfer_disabled: 'Les transferts d’argent ne sont pas encore disponibles.',
  transfer_unavailable: 'Les transferts sont momentanément indisponibles : réessayez plus tard. Vous n’avez pas été débité.',
  transfer_method_unavailable: 'Cette destination n’est plus proposée. Choisissez-en une autre.',
  transfer_below_min: 'Le montant est inférieur au minimum de cette destination.',
  transfer_above_max: 'Le montant dépasse le maximum de cette destination.',
  transfer_limit: 'Ce montant dépasse la limite de transfert autorisée. Essayez un montant plus petit ou réessayez demain.',
  transfer_beneficiary_invalid: 'Les informations du bénéficiaire sont incorrectes : vérifiez-les. Vous n’avez pas été débité.',
  transfer_price_changed: 'Le prix a changé : vérifiez le nouveau total puis confirmez.',
  transfer_not_found: 'Transfert introuvable.',
  transfer_no_proof: 'Aucun justificatif de livraison n’est encore disponible.',
};
