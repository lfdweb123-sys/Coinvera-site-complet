=== Coinvera Donations ===
Requires at least: 5.8
Requires PHP: 7.4
Stable tag: 1.2.3

Dons et cagnottes par carte ou crypto via Coinvera, sur WordPress : seul ou avec WooCommerce.

== Description ==
* Au paiement, le client choisit sur la page Coinvera : carte bancaire, crypto-monnaie, ou une seconde option crypto (USDT, USDC, BNB, Solana, TON et autres).
* Cagnottes avec objectif, date limite, montant minimum et montants suggérés.
* Dons libres et dons anonymes, message du donateur, mur des donateurs.
* Paiement par carte ou crypto hébergé par Coinvera : aucune donnée de carte ne transite par votre site.
* Un don n'est compté qu'après relecture du paiement auprès de l'API Coinvera (statut, mode réel, montant, référence).
* Liste des dons, export CSV, e-mails de notification et de remerciement, outils RGPD de WordPress.
* Mode WooCommerce : le don passe par le panier et la passerelle de votre choix, et est compté quand la commande est payée (compatible HPOS et blocs).
* Webhook configuré automatiquement (confirmation immédiate des dons), sans remplacer ceux de vos autres sites ou plugins.
* Même licence que le plugin WooCommerce Coinvera.

== Installation ==
1. Extensions > Ajouter > Téléverser le fichier ZIP, puis activer.
2. Dons Coinvera > Réglages : saisir la licence et les clés API (tableau de bord Coinvera) puis enregistrer : le webhook se configure tout seul.
3. Dons Coinvera > Cagnottes : créer une cagnotte et placer son shortcode dans une page.

== Shortcodes ==
[coinvera_campaign id="12"] — cagnotte complète.
[coinvera_donate] ou [coinvera_donate id="12"] — formulaire de don.
[coinvera_progress id="12"] — barre de progression.
[coinvera_donors id="12" limit="10"] — derniers donateurs.

== Changelog ==
= 1.2.3 =
* Au paiement, le client choisit sur la page Coinvera : carte bancaire, crypto-monnaie, ou une seconde option crypto (USDT, USDC, BNB, Solana, TON et autres).

= 1.2.1 =
Licence : le plugin indique son nom au serveur, pour que la désactivation d'un plugin ne libère pas le site tant qu'un autre plugin Coinvera l'utilise.

= 1.2.0 =
Webhook automatique : enregistré à la sauvegarde des réglages, ajouté à ceux du compte sans les remplacer (5 URL maximum).

= 1.1.0 =
Mode WooCommerce : dons au panier, comptés à la commande payée, retirés si remboursée ou annulée.

= 1.0.0 =
Première version.
