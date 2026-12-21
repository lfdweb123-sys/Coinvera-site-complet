# La caisse (caisse.coinvera.me)

PWA payante (aucune offre gratuite) : commandes + liens de paiement WhatsApp, relances des impayés, catalogue en ligne, portefeuille, retrait automatique, notifications push.

## Mise en route
1. **DNS / Vercel** : ajouter le domaine `caisse.coinvera.me` au projet. `proxy.ts` le réécrit vers `/caisse/*`.
2. **Firebase** : Authentication › Paramètres › Domaines autorisés › ajouter `caisse.coinvera.me` (et retirer toute restriction de référent de la clé API qui l'exclurait).
3. **Variables d'environnement** : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`), `FEEXPAY_WEBHOOK_SECRET` (secret `fxp_whsec_…`, requis pour les webhooks de retrait), optionnelles : `CAISSE_URL`, `FEEXPAY_PAYOUT_STATUS_PATH` (défaut `/api/payouts/status/public/{reference}`), `FEEXPAY_NG_PAYOUT_ROUTE`.
4. **FeexPay** : activer les payouts, alimenter le solde. Les frais de retrait sont débités du solde du site (le marchand reçoit le montant exact). Webhook inchangé : `https://www.coinvera.me/api/webhooks/feexpay`.

## Règles
- Le client paie la commission (2 % par défaut, réglable dans Admin › Caisse) et les frais FeexPay ; le marchand reçoit exactement le total de la commande.
- Abonnement obligatoire (Essentiel / Pro / Business, 30 jours) ; portefeuille et retraits restent consultables à l'expiration.
- Pays : uniquement ceux pris en charge par FeexPay (BJ, TG, CI, CG, SN, BF, NG).
- Retraits : automatiques via FeexPay Payout, statut relu par la tâche existante `/api/cron/payments` (pas de nouvelle tâche) et par webhook ; cas incertains en « à vérifier » (jamais renvoyés automatiquement) ; résolution manuelle dans Admin › Caisse (même administration que Coinvera).
- Paiements clients : tous les moyens FeexPay (mobile money, Coris et B-MO en 2 étapes avec code SMS, virement et Pay with Bank au Nigéria, carte Visa/Mastercard en FCFA). La carte exige que le KYB carte de la boutique FeexPay soit validé (https://app-v2.feexpay.me/card-kyb).
- Frais de retrait : payés par le marchand. Il saisit le montant à recevoir ; son portefeuille est débité de ce montant plus les frais (taux réglable dans Admin › Caisse, 2 % par défaut). Un refus rembourse le total.
- Non proposés : retraits Orange/Wave Burkina (OTP bénéficiaire requis).
- Sous-domaine en 404 : ajouter `caisse.coinvera.me` dans Vercel › Settings › Domains (CNAME `caisse` → `cname.vercel-dns.com`).
