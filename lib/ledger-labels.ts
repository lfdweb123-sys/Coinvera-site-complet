// Libellés français des opérations du registre comptable : l'utilisateur ne voit jamais un code technique (card_done, card_reserve…).
export const ENTRY_LABELS: Record<string, string> = {
  payment_settled: 'Paiement crédité', topup: 'Recharge du solde', fiat_deposit: 'Dépôt par carte ou mobile money', admin_adjustment: 'Ajustement par Coinvera',
  withdrawal_reserved: 'Retrait réservé', withdrawal_completed: 'Retrait terminé', withdrawal_released: 'Réservation de retrait libérée',
  card_deposit: 'Recharge du crédit cartes', card_reserve: 'Carte virtuelle (montant réservé)', card_done: 'Carte virtuelle (paiement confirmé)', card_release: 'Carte virtuelle (montant remis sur le solde)', card_refund_advance: 'Carte virtuelle (remboursement avancé)', card_refund_settle: 'Carte virtuelle (remboursement confirmé)',
  vault_release: 'Déblocage du compte bloqué', card_fee: 'Frais de carte', card_fee_refund: 'Frais de carte remboursés',
  bank_deposit: 'Virement reçu sur votre compte bancaire', transfer_reserve: 'Transfert d’argent (montant réservé)', transfer_done: 'Transfert d’argent (envoyé)', transfer_release: 'Transfert d’argent (montant remis sur le solde)', scarab_deposit: 'Recharge du crédit carte pro', scarab_reserve: 'Carte pro (montant réservé)', scarab_done: 'Carte pro (paiement confirmé)', scarab_release: 'Carte pro (montant remis sur le solde)', scarab_refund: 'Carte pro remboursée', scarab_withdraw: 'Retrait du crédit carte pro', scarab_fees: 'Carte pro (frais)', scarab_reserved: 'Carte pro (montant réservé)',
  smspva_reserve: 'WhatsApp et SMS (montant réservé)', smspva_settle: 'WhatsApp et SMS (achat confirmé)', smspva_release: 'WhatsApp et SMS (montant remis sur le solde)', smspva_refund: 'WhatsApp et SMS remboursé',
  numbers_reserve: 'WhatsApp et telegram 1 (montant réservé)', numbers_settle: 'WhatsApp et telegram 1 (achat confirmé)', numbers_release: 'WhatsApp et telegram 1 (montant remis sur le solde)',
  proxnum_reserve: 'WhatsApp et telegram 2 (montant réservé)', proxnum_done: 'WhatsApp et telegram 2 (achat confirmé)', proxnum_release: 'WhatsApp et telegram 2 (montant remis sur le solde)', proxnum_refund: 'WhatsApp et telegram 2 remboursé',
  esim_reserve: 'eSIM Pro (montant réservé)', esim_done: 'eSIM Pro (achat confirmé)', esim_release: 'eSIM Pro (montant remis sur le solde)', esim_refund: 'eSIM Pro remboursée',
  purchase_activation: 'Activation du compte', whatsapp_message_billed: 'Message WhatsApp facturé',
};
/** Libellé lisible d'un type d'opération ; pour un type inconnu : le code en toutes lettres (« card_done » → « Card done »), jamais le code brut. */
export const entryLabel = (type: string): string => ENTRY_LABELS[type] ?? (String(type || 'Opération').replace(/[_-]+/g, ' ').trim().replace(/^./, c => c.toUpperCase()));
