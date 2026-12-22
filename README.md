# Coinvera

Next.js (App Router) + Firebase Auth/Firestore (sans Storage) + Vercel.

## Etat
Livre : site public, authentification (email, Google, GitHub), dashboard marchand, dashboard admin, registre comptable, API v1 signee, activation API, licences WooCommerce, plugin WooCommerce, documentation (/docs), support Brevo, regles Firestore, tests unitaires.
NON TESTE en conditions reelles : aucun appel vers le prestataire d'encaissement, Bybit ou Brevo n'a ete execute. Ne pas lancer en production avant les verifications ci-dessous.

## A verifier avant production
1. Webhook du prestataire : champ portant l'identifiant du paiement (app/api/webhooks/processor/route.ts).
2. Bybit : parametres de /v5/asset/withdraw/create (requestId, forceChain, accountType), statuts de retrait, whitelist IP, droit Withdraw uniquement.
3. Autorisations legales pour detenir et redistribuer des fonds de tiers ; textes dans lib/legal.ts a completer et faire valider.
4. docs/SECURITY-TESTS.md (concurrence, double credit, double retrait) sur l'emulateur Firestore.
5. Limites connues : journal API sans code reponse ni duree ; pas de recherche par crypto (paiements par carte) ; remboursements non geres ; protection de session via jeton Firebase (pas de cookie serveur).

## Installation
1. `npm install` puis `npm test`.
2. Copier `.env.example` en `.env.local` et remplir. `openssl rand -hex 32` pour API_SECRET_ENC_KEY et CRON_SECRET.
3. Firebase : activer Authentication (email, Google, GitHub), creer Firestore, `firebase deploy --only firestore:rules`. Autoriser les domaines coinvera.me dans Authentication.
4. Premier admin : creer un compte, puis `node scripts/set-admin.mjs <uid>`.
5. Vercel : importer le depot, renseigner les variables, ajouter les domaines coinvera.me, www et docs.coinvera.me (meme projet). Pas de cron Vercel : le traitement des retraits est déclenché par cron-job.org (voir ci-dessous).
6. DNS : CNAME www et docs vers cname.vercel-dns.com ; apex selon les instructions Vercel.
7. Declarer l'URL https://www.coinvera.me/api/webhooks/processor chez le prestataire d'encaissement et renseigner PROCESSOR_WEBHOOK_SECRET.
   Encaissement par ScarabPay (projet de paiement, cles et webhook distincts des cartes) : SCARABPAY_API_KEY (sk_live_…, production uniquement), declarer https://www.coinvera.me/api/webhooks/scarabpay et copier son secret dans SCARABPAY_PAY_WEBHOOK_SECRET. Le client choisit sur /pay/choose/<id> : « Payer par carte » (prestataire historique, webhooks/processor) ou « Payer en crypto » (ScarabPay) ; COLLECTION_PROVIDER=processor ou scarabpay n'en propose qu'un (facultatif). Paiements tardifs ou incomplets credites automatiquement.
   Numeros SMSPVA (facultatif) : SMSPVA_API_KEY (+ SMSPVA_MARKUP_BPS) ; tache cron-job.org GET https://www.coinvera.me/api/cron/smspva toutes les 5 minutes (en-tete Authorization: Bearer CRON_SECRET) : rembourse les commandes expirees meme si l'utilisateur a quitte la page.
8. Brevo : verifier l'expediteur SUPPORT_EMAIL. Plugins : public/downloads/coinvera-crypto-gateway.zip (WooCommerce) et public/downloads/coinvera-{donations,invoices,subscriptions,tickets,guard,reminders,cod,installments}.zip (sources dans plugins/).

## Cron des retraits (cron-job.org)
Créez une tâche sur cron-job.org : URL `https://www.coinvera.me/api/cron/withdrawals`, méthode GET, toutes les 5 minutes (ou chaque minute), et ajoutez l'en-tête `Authorization: Bearer <valeur de CRON_SECRET>`. La réponse attendue est `{"ok":true}`.

## Pagination
Toutes les listes sont paginées côté serveur (`?page=1&size=20`, size max 100), sans index Firestore : le serveur lit au plus 5000 documents d'un marchand, les trie et découpe la page demandée.

## Domaines (Vercel + DNS)
Ajoutez au même projet Vercel : `www.coinvera.me` (principal), `api.coinvera.me`, `docs.coinvera.me`, `status.coinvera.me`. Chez votre registrar, créez un CNAME pour chacun (www, api, docs, status) vers la valeur indiquée par Vercel, et redirigez `coinvera.me` vers `www.coinvera.me`. Le middleware route les sous-domaines : `docs.` -> documentation, `status.` -> état des services, `api.` -> API (`https://api.coinvera.me/v1/payments`). Dans Firebase Authentication, autorisez ces domaines.
Variable : `NEXT_PUBLIC_SITE_URL=https://www.coinvera.me`. `CAPTCHA_SECRET` est facultatif (par défaut `API_SECRET_ENC_KEY`).

## Vérification e-mail, mot de passe et 2FA
Aucun e-mail Firebase n'est utilisé : le code à 6 chiffres (inscription et réinitialisation du mot de passe) est envoyé par Brevo avec un modèle HTML maison. `SUPPORT_EMAIL` doit être un expéditeur validé dans Brevo. La 2FA est une application TOTP (Google Authenticator, Authy…), vérifiée à chaque nouvelle connexion.

## Activation par cryptomonnaie
La page `/dashboard/activate` affiche vos adresses `PAY_ADDR_*` (variables d'environnement). Chaque commande reçoit un **montant unique** ; le paiement est détecté en scrutant l'adresse (TRON, EVM pour les tokens, Bitcoin, Litecoin, Solana) ou via le hash de transaction (obligatoire pour ETH et BNB natifs). Monero n'est pas pris en charge (vérification impossible sans portefeuille dédié). Les confirmations manuelles sont possibles dans Admin > Crypto Orders. Non testé sur le réseau réel : faites un essai avec un petit montant par devise avant le lancement.

## Journaux
Tous les événements importants sont écrits en JSON dans Vercel > Logs (champ `event`, ex. `webhook.received`, `withdraw.queued`, `otp.sent`, `crypto.order_confirmed`). Les secrets sont masqués automatiquement.

## Sous-domaines
`helpcenter.coinvera.me` (centre d'aide) s'ajoute comme les autres sous-domaines dans Vercel.

## Crons (cron-job.org)
1. Retraits : `https://www.coinvera.me/api/cron/withdrawals`, toutes les 5 minutes.
2. Paiements carte (filet de sécurité si un webhook est manqué ; envoie aussi, une seule fois, un rappel par e-mail au client d’un lien de paiement dont l’e-mail était renseigné et dont le paiement est resté inachevé depuis 30 min) : `https://www.coinvera.me/api/cron/payments`, toutes les 10 minutes.
3. Nettoyage des comptes fantômes : `https://www.coinvera.me/api/cron/auth-cleanup`, une fois par jour (même en-tête `Authorization`). Supprime uniquement les utilisateurs e-mail / mot de passe jamais vérifiés, vieux de plus de 24 h, sans profil marchand ni compte administrateur.
Pour chacun : méthode GET, en-tête `Authorization: Bearer <valeur de CRON_SECRET>`. Réponse attendue : `{"ok":true,...}`.

## Plugin de dons (WordPress)
Source : `plugins/coinvera-donations/` (fonctionne seul ou avec WooCommerce, même licence que le plugin WooCommerce). Deux modes de paiement, au choix dans les réglages : direct (API Coinvera) ou via WooCommerce (produit « Don » masqué, don enregistré quand la commande est payée, retiré si elle est annulée, échouée ou remboursée ; boutique en USD uniquement). L'archive téléchargeable est `public/downloads/coinvera-donations.zip` ; à chaque modification du plugin, incrémentez la version dans `plugins/coinvera-donations/coinvera-donations.php` (en-tête et `CVD_VERSION`) ET dans `lib/plugins.ts`, puis régénérez l'archive : `cd plugins && zip -rq ../public/downloads/coinvera-donations.zip coinvera-donations -x '*.DS_Store'`. `npm test` vérifie la cohérence des versions et le contenu de l'archive. Les mises à jour WordPress interrogent `/license/update?plugin=donations`.
Confirmation des dons : relecture du paiement via l'API (jamais sur un simple retour navigateur), par webhook enregistré automatiquement à la sauvegarde des réglages (`PUT /v1/webhooks`) et, en secours, par vérification toutes les 5 minutes (WP-Cron). Un compte peut avoir jusqu'à 5 URL de webhook (`lib/webhook-urls.ts`) : `PUT /v1/webhooks` ajoute l'URL sans remplacer les autres, tous les événements partent vers toutes les URL avec le même secret.

## Plugins WordPress (dons, factures, abonnements, billetterie, anti-fraude, relances, paiement à la livraison, paiement en plusieurs fois)
Sources dans `plugins/coinvera-<nom>/` ; pages de présentation `/dons`, `/factures`, `/abonnements`, `/billetterie`, hub `/plugins` ; liste et versions dans `lib/plugins.ts` (`PLUGIN_VERSIONS`, `LISTED`). Tous utilisent la **même licence unique** et le même webhook automatique (jusqu'à 5 URL par compte ; chaque plugin ignore les références des autres : `cvd:`, `cvi:`, `cvs:`, `cvt:`). Règle commune : un paiement n'est jamais validé sur un retour navigateur ou le contenu d'un webhook, il est relu auprès de l'API (statut, mode réel, montant, référence).

- **Licence par plugin** : chaque plugin envoie `plugin=<clé>` à `/license/activate|check|deactivate` ; le serveur garde un « emplacement » par site et par plugin (`lib/license-slots.ts`). Désactiver un plugin ne libère le site que si plus aucun plugin Coinvera ne l'utilise. **Déployez le serveur avant d'installer les plugins** (les anciens sites sont considérés comme utilisant WooCommerce).
- **Nouvelle version d'un plugin** : incrémentez la version dans le fichier principal (en-tête et constante `CVx_VERSION`), dans `readme.txt` et dans `PLUGIN_VERSIONS`, puis régénérez l'archive : `cd plugins && zip -rq ../public/downloads/coinvera-<nom>.zip coinvera-<nom> -x '*.DS_Store'`. `npm test` vérifie la cohérence des versions et le contenu des archives.
- **Factures** (`cvi`) : factures numérotées, page privée avec lien de paiement, relances par paliers, reçus. **Abonnements** (`cvs`) : plans, échéances par e-mail, accès aux contenus, cron horaire. **Billetterie** (`cvt`) : jauge garantie sous verrou MySQL (`GET_LOCK`), QR codes (bibliothèque MIT `qrcode-generator` embarquée), contrôle d'entrée.
- **Paiement à la livraison** (`cvc`, `/paiement-livraison`) : confirmation WhatsApp avant expédition (lien signé HMAC vers une page à deux boutons : seul un POST modifie la commande, l'aperçu de lien WhatsApp ne confirme rien) et score de fiabilité par identifiants hachés (voir l'en-tête de `class-cvc-score.php` pour la formule). **Paiement en plusieurs fois** (`cvp`, `/paiement-en-plusieurs-fois`) : acompte / 2 / 3 fois par frais négatif au checkout classique, une commande « enfant » par échéance restante avec lien de paiement, blocage de « Terminée » tant que le plan n'est pas soldé ; incompatible déclaré avec le checkout en blocs.
- **Messages WhatsApp** : `POST /v1/whatsapp` accepte les `kind` `cart`, `status`, `cod` et `installment`. Les modèles Meta correspondants (réglables dans Admin → Tarifs) doivent être créés et approuvés dans le Business Manager (facturation : même webhook `/api/webhooks/whatsapp`, débit uniquement à la livraison confirmée par Meta, au tarif « utilitaire » pour `status`, `cod` et `installment`, « marketing » pour `cart`), catégorie *utilitaire* pour `cod` et `installment` : `cvc_cod_confirm` ({{1}} boutique, {{2}} n° de commande, {{3}} lien) et `cvp_installment_due` ({{1}} boutique, {{2}} n° de commande, {{3}} montant, {{4}} lien).
- **WhatsApp de La caisse** : à la création d’une commande, modèle utilitaire `cvc_caisse_pay` ({{1}} boutique, {{2}} n° de commande, {{3}} lien), à créer et faire approuver dans Meta : « Bonjour, merci pour votre commande chez {{1}}. Pour payer la commande n°{{2}}, ouvrez ce lien : {{3}} Merci de votre confiance. »
- Non couvert : l'intégration WooCommerce des plugins factures, abonnements et billetterie (seul le plugin de dons l'a).

## Réseaux sociaux du pied de page

Collez les adresses complètes dans `SOCIALS` (fichier `lib/site.ts`). Un réseau laissé vide n'est pas affiché.

## Numéros virtuels (ProxNum)
Page publique `/proxnum`, page utilisateur `/dashboard/proxnum` (numéro temporaire + location), paiement **uniquement avec le solde disponible**. Code : `lib/proxnum/` (client API, prix, commandes), routes `app/api/proxnum/*`.
Configuration : `PROXNUM_API_KEY` (clé revendeur, serveur uniquement), marge `PROXNUM_MARKUP_BPS` (défaut 20000 = +200 %, soit 3 × le prix ProxNum) et `PROXNUM_MARKUP_FLAT_USD`. Sans clé, le module est inactif.
Comptabilité (partie double) : réservation disponible -> `proxnum_reserved` avant l'achat ; succès = coût ProxNum (`central:funds`) + marge (`platform:revenue`) ; échec définitif = fonds rendus ; annulation acceptée = remboursement intégral (une seule fois). Un achat d'issue incertaine (délai dépassé, erreur 5xx) reste réservé (« review ») jusqu'au rapprochement.
Cron (cron-job.org) : `https://www.coinvera.me/api/cron/proxnum`, toutes les 5 minutes, GET, en-tête `Authorization: Bearer <CRON_SECRET>` ; réponse attendue `{"ok":true,...}`.


### Numéros WhatsApp et Telegram (5sim)
Page publique `/numeros-virtuels`, achat dans `/dashboard/numeros`, suivi exploitant dans `/admin/numbers`. Code : `lib/numbers/` (client `fivesim.ts` écrit d'après https://5sim.net/docs, moteur `orders.ts`).
- Variable d'environnement : `FIVESIM_API_KEY` (clé API 5sim, section *API* du compte). Réglages dans Admin → Tarifs : `numbersEnabled` et `numbersPriceXof` (8 500 XOF par défaut, converti en USD au taux du jour via `liveRate('XOF')`).
- Paiement uniquement avec le solde disponible (rechargeable par `TopupModal`). Écritures en partie double : réservation `available → fsim_reserved`, code reçu `fsim_reserved → platform:revenue`, sinon `fsim_reserved → available` (annulation, délai dépassé, numéro refusé, échec d'achat). Le coût 5sim n'est pas passé en écriture (devise du compte 5sim inconnue) : `providerPrice` est conservé sur chaque commande pour le rapprochement.
- Cron (cron-job.org) : `https://www.coinvera.me/api/cron/numbers`, toutes les 5 minutes, GET, en-tête `Authorization: Bearer <CRON_SECRET>`. Il relit chez 5sim chaque commande en attente ou incertaine et rembourse même si l'utilisateur a quitté la page.
- Le solde de réservation `fsim_reserved` est compté dans le contrôle de cohérence (`/api/admin/reconcile`).
- Règles de la documentation 5sim appliquées : **note** par utilisateur (96 au départ ; recharge +8, code reçu +0,5 avant la fin du délai / +0,4 après, expiration −0,15, annulation −0,1, ban −0,1 ; à zéro : achats bloqués 24 h puis retour à 96), dans `lib/numbers/rating.ts`, modifiée dans la même transaction que le règlement ou le remboursement ; **limites de requêtes** (100/s documentés, plafonnés à 90/s ; 5 réponses 429/503 en 10 minutes = plus aucun appel pendant 10 minutes), dans `lib/numbers/limits.ts` ; vérification du stock **en direct** (« prices by country and product ») avant toute réservation.
- Autres paramètres : pays `any`, opérateur choisi, `reuse`, `voice`, renvoi d'appel (numéro international sans +, **longueur validée par pays** avec `libphonenumber-js` : la documentation écrit « 11 digits » mais son exemple en a 12 et le Bénin 13), `ref` (variable facultative `FIVESIM_REF`), prix maximal (réglage `numbersMaxCost` et limites de prix par produit dans `/admin/numbers`).
- Volontairement non repris : la location de numéros (*hosting*, avec sa boîte de réception SMS) et l'API vendeur, qui ne concernent pas des vérifications WhatsApp / Telegram.
NON TESTE contre l'API réelle : faire un achat de test (numéro temporaire, location, annulation, prolongation) avec un petit solde avant le lancement. Les libellés de pays/services (lib/proxnum/pricing.ts) se limitent aux codes connus ; les autres s'affichent « Pays n° X » / code du service (voir « Codes pays » et « Codes service » de ProxNum).

## eSIM de voyage (eSIM Access)
Page publique `/esim` (explorateur de destinations avec recherche, filtres par région et prix « à partir de »), page utilisateur `/dashboard/esim` (onglets Boutique et Mes eSIM : recherche, filtres portée / région / volume / validité / tri, tableau adapté mobile, tablette et ordinateur), paiement **uniquement avec le solde disponible**. Code : `lib/esim/` (client API, catalogue et prix, commandes), routes `app/api/esim/*`, webhook `app/api/webhooks/esim`, cron `app/api/cron/esim`.
Configuration : `ESIMACCESS_ACCESS_CODE` (serveur uniquement), `ESIMACCESS_SECRET_KEY` (signature HMAC facultative), marge `ESIM_MARKUP_BPS` (défaut 3000 = +30 %) et `ESIM_MARKUP_FLAT_USD`, `ESIM_WEBHOOK_TOKEN`. Sans code d'accès, le module est inactif.
Comptabilité (partie double) : réservation disponible -> `esim_reserved` avant l'achat ; succès (profil livré) = coût eSIM Access (`central:funds`) + marge (`platform:revenue`) ; échec définitif = fonds rendus ; annulation d'une eSIM jamais installée = remboursement intégral (une seule fois). Un achat d'issue incertaine reste réservé (« review ») jusqu'au rapprochement, retrouvé par son identifiant de transaction déterministe (jamais de double commande).
Webhook à déclarer chez eSIM Access (console ou `POST /webhook/save`) : `https://www.coinvera.me/api/webhooks/esim?token=<ESIM_WEBHOOK_TOKEN>`. Le contenu d'un webhook n'est jamais cru : il sert de signal pour relire la commande à la source.
Cron (cron-job.org) : `https://www.coinvera.me/api/cron/esim`, toutes les 5 minutes, GET, en-tête `Authorization: Bearer <CRON_SECRET>` ; réponse attendue `{"ok":true,...}`.
Fonctions de l'API eSIM Access couvertes : liste des forfaits (volume total et « par jour »), règles de remise par durée (`/discountRule/list`), commande (`periodNum` pour les forfaits par jour, de 1 à 365 jours), lecture des profils (QR code, code d'activation, consommation), annulation remboursée, recharge (`/esim/topup`, jusqu'à 9 par eSIM, une à la fois, non annulable), webhooks (ORDER_STATUS, ESIM_STATUS, DATA_USAGE, VALIDITY_USAGE, CHECK_HEALTH ; SMDP_EVENT ignoré), solde revendeur, et côté exploitant (`/admin/esim`) suspension, réactivation, révocation (non remboursable) et envoi de SMS. La lecture de consommation passe par `/esim/query` (mise à jour toutes les 2 à 3 h chez le prestataire, comme « Usage Check »).
Prix d'un forfait par jour = prix d'un jour x nombre de jours x ratio du palier, plus marge, arrondi au cent supérieur ; le coût enregistré est une estimation (le prestataire peut arrondir au cent). NON TESTE contre l'API réelle : faire un achat de test, une recharge, une annulation et vérifier le webhook avec un petit solde avant le lancement.
