// Messages affichés pour la création d'entreprise (jamais de code technique ni de nom de prestataire).
export const FORMATION_ERR: Record<string, string> = {
  formation_disabled: 'Ce service n’est pas encore activé.',
  formation_offer_unavailable: 'Cette offre n’est pas disponible pour le moment.',
  formation_incomplete: 'Le dossier est incomplet : remplissez les champs et ajoutez les documents demandés.',
  formation_terms_required: 'Acceptez les conditions du service pour payer.',
  formation_locked: 'Ce dossier ne peut plus être modifié à ce stade.',
  formation_file_type: 'Format refusé : envoyez un PDF, une image JPG ou PNG.',
  formation_file_size: 'Fichier trop lourd : 4 Mo au maximum.',
  formation_file_limit: 'Nombre maximal de fichiers atteint pour ce dossier.',
  formation_limit: 'Vous avez trop de dossiers non payés : terminez ou annulez-en un.',
  formation_not_cancellable: 'Ce dossier ne peut plus être annulé. Écrivez-nous dans la messagerie du dossier.',
  formation_transition: 'Ce changement de statut n’est pas possible depuis le statut actuel.',
  formation_documents_missing: 'Ajoutez au moins un document final avant de marquer « Documents livrés ».',
  formation_provider_required: 'Choisissez le prestataire avant de transmettre le dossier.',
  formation_refund_invalid: 'Montant de remboursement invalide.',
};
