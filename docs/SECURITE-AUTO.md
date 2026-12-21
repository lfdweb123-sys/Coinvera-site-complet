# Défense automatique

- **Compte verrouillé** (`merchants/{uid}.securityLock`) : aucun appel d'API ne passe (403 `account_locked`), le tableau de bord affiche uniquement la page « Compte verrouillé » (appel au support). Jamais pour un administrateur.
  - `no_funds` : solde total à 0 et 3 refus « fonds insuffisants » en 30 min.
  - `admin_probe` : un non-administrateur appelle une route d'administration (immédiat).
  - `fuzzing` : 40 requêtes invalides en 10 min.
- **IP bloquée** (`blocked_ips`, 24 h) : page `/acces-refuse` (403) ou JSON 403 pour l'API.
  - `brute_force` : 15 refus de limite de débit en 10 min depuis la même adresse.
  - `scan` : 3 requêtes vers des chemins de piratage (.env, .git, wp-admin, ../…) en 10 min.
- Alerte : e-mail (SUPPORT_EMAIL + REFILL_ALERT_EMAILS), notification dans la cloche de chaque admin, entrée dans `security_alerts`.
- Déblocage : Administration › Alertes de sécurité (journalisé). Variable `SUPPORT_PHONE` = numéro affiché à l'utilisateur verrouillé.
- Un compte n'est jamais verrouillé à cause des échecs d'un tiers : les attaques anonymes bloquent l'IP.

## Filtre des adresses (proxy.ts)
- Toute adresse contenant une signature d'attaque (script injecté, injection SQL ou NoSQL, `../`, double encodage, fichiers sensibles) reçoit directement la page « Accès refusé » (403 ; JSON `access_denied` pour l'API). Après plusieurs essais, l'IP est bloquée.
- Le filtre couvre aussi les adresses contenant un point (`/.env`, `/wp-login.php`). Seuls les fichiers statiques connus y échappent.
- Les contenus envoyés dans le corps des requêtes sont contrôlés par les schémas de chaque route, et échappés à l'affichage et dans les e-mails.
