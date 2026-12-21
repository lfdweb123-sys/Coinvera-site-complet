// Messages d'erreur de la caisse (sûrs côté navigateur).
export const CAISSE_ERR: Record<string, string> = {
  caisse_no_shop: 'Créez d’abord votre boutique.', caisse_exists: 'Votre boutique existe déjà.', caisse_country: 'La caisse n’est pas encore disponible dans ce pays.', caisse_slug_taken: 'Ce nom de boutique est déjà pris : choisissez-en un autre.',
  caisse_subscription_required: 'Un abonnement actif est nécessaire pour cette action. Choisissez une formule dans Abonnement.', caisse_suspended: 'Cette boutique est suspendue. Contactez le support.',
  caisse_plan_orders: 'La limite mensuelle de commandes de votre formule est atteinte. Passez à la formule supérieure.', caisse_plan_products: 'La limite de produits de votre formule est atteinte. Passez à la formule supérieure.',
  caisse_amount: 'Montant invalide pour ce pays.', caisse_empty: 'Ajoutez au moins un article.', caisse_order_paid: 'Cette commande est déjà payée.', caisse_order_closed: 'Cette commande est annulée.', caisse_shop_closed: 'Cette boutique n’accepte pas de commandes pour le moment.',
  caisse_withdraw_min: 'Montant inférieur au minimum de retrait.', caisse_withdraw_balance: 'Solde insuffisant pour ce retrait.', caisse_payout_missing: 'Renseignez d’abord votre compte de retrait.', caisse_payout_locked: 'Le compte de retrait vient d’être modifié : retrait possible 24 h après la modification, par sécurité.', caisse_verify: 'Confirmez d’abord votre adresse e-mail.', caisse_too_many_pending: 'Trop de paiements en attente. Terminez-les ou patientez quelques minutes.',
  caisse_method: 'Moyen de paiement indisponible dans ce pays.', caisse_remind_soon: 'Une relance a déjà été envoyée il y a moins d’une heure.', caisse_remind_none: 'Ce client n’a pas d’adresse e-mail : relancez-le par WhatsApp.',
};
