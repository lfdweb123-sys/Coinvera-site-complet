// Statuts d'un dossier et passages autorisés (côté administration).
export const STATUS: Record<string, [string, string]> = {
  draft: ['info', 'Brouillon'], information_required: ['warn', 'Informations requises'], documents_required: ['warn', 'Documents requis'], ready_for_payment: ['info', 'Prêt à payer'],
  paid: ['ok', 'Payé'], under_review: ['info', 'En vérification'], submitted: ['info', 'Transmis au prestataire'], processing: ['info', 'En cours'], additional_info: ['warn', 'Informations complémentaires demandées'],
  registered: ['ok', 'Société immatriculée'], documents_delivered: ['ok', 'Documents livrés'], completed: ['ok', 'Terminé'], rejected: ['bad', 'Refusé'], cancelled: ['bad', 'Annulé'], refunded: ['info', 'Remboursé'],
};
export const EDITABLE = ['draft', 'information_required', 'documents_required', 'ready_for_payment'];
export const CLIENT_EDIT = [...EDITABLE, 'additional_info'];
export const NEXT: Record<string, string[]> = {
  paid: ['under_review', 'additional_info', 'rejected'], under_review: ['submitted', 'additional_info', 'rejected'], submitted: ['processing', 'additional_info', 'rejected'],
  processing: ['registered', 'additional_info', 'rejected'], additional_info: ['under_review', 'rejected'], registered: ['documents_delivered'], documents_delivered: ['completed'],
};
