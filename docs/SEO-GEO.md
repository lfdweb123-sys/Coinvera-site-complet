# SEO et GEO de Coinvera (audit du 24-25 décembre 2026)

Aucune position ni citation par un moteur ou une IA n'est garantie.

## Audit initial
| Constat | Gravité | État |
|---|---|---|
| La vérification anti-robot redirigeait les robots des assistants IA (OAI-SearchBot, ClaudeBot, PerplexityBot…) | Forte | Corrigé |
| Sitemap sans `/docs` | Moyenne | Corrigé |
| Pages du site servies aussi sur docs./helpcenter./status. | Moyenne | Redirigées (308) |
| `/caisse` et `caisse.coinvera.me` sans adresse de référence | Moyenne | Canonique ajoutée |
| Pas de page « À propos », pas de page 404 en français | Moyenne | Créées |
| Aucune page répondant aux recherches par pays | Moyenne | 5 pages créées |
| La page Cartes annonçait « jamais autre chose » que le total, alors que la carte standard a des frais d'usage | Forte (exactitude) | Texte corrigé |
| Titres et descriptions trop longs | Faible | Corrigé |
| Toutes les pages sont rendues à chaque requête (jeton CSP) : pas de cache CDN, TTFB plus élevé | Moyenne | Non modifié (sécurité) |
| Version anglaise : seulement une traduction automatique côté navigateur, non indexable | Moyenne | À faire |

Déjà en place : Next.js 16 (App Router), métadonnées et Open Graph par page, canoniques, images décrites, données structurées (Organization, BlogPosting, BreadcrumbList, FAQPage, SoftwareApplication), X-Robots-Tag sur les zones privées.

## Robots
- Recherche : Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot, Perplexity-User.
- Entraînement (autorisés ; pour refuser, `app/robots.ts`, ligne TRAINING) : GPTBot, ClaudeBot, Google-Extended.
- L'identité d'un robot (User-Agent) peut être imitée : seules les pages publiques sont concernées, les API restent protégées.
- Gemini s'appuie sur l'index Google, Copilot sur l'index Bing.

## Mots-clés par page (une intention = une page)
| Page | Cibles |
|---|---|
| `/` | passerelle de paiement, accepter les paiements par carte, retrait USDT |
| `/carte-bancaire-virtuelle-afrique` | carte bancaire virtuelle Afrique, carte Visa virtuelle Afrique, carte prépayée en ligne, virtual card Africa (en attente d'une page anglaise) |
| `/carte-visa-virtuelle-benin` | carte bancaire (virtuelle) au Bénin, carte Visa virtuelle Bénin, paiement en ligne au Bénin |
| `/carte-virtuelle-cote-ivoire` | carte virtuelle Côte d'Ivoire, carte Visa virtuelle CI |
| `/carte-virtuelle-senegal` | carte (Visa) virtuelle Sénégal |
| `/carte-virtuelle-cameroun` | carte (Visa) virtuelle Cameroun |
| `/cartes` | carte virtuelle Visa / Mastercard rechargeable |
| `/esim`, `/proxnum`, `/numeros-virtuels` | eSIM voyage, numéro virtuel SMS, WhatsApp, Telegram |

`/carte-bancaire-benin` et `/acheter-carte-bancaire-en-ligne` n'ont pas été créées : même intention que les pages ci-dessus (risque de doublon).

## Calendrier éditorial (1 à 2 articles par mois, relus par une personne)
1. Payer la publicité en ligne depuis l'Afrique avec une carte virtuelle.
2. Paiement refusé avec une carte virtuelle : causes et solutions.
3. Utiliser une eSIM en voyage depuis le Bénin.
4. Vendre sur WhatsApp : encaisser sans capture d'écran (La caisse).
5. Recevoir des USDT : précautions et réglementation.

Ne pas publier en série des textes génériques.

## Anglais
Créer de vraies pages `/en/...` (en-tête, pied de page et contenu traduits, `lang="en"`), en commençant par les cartes virtuelles et l'encaissement, puis ajouter `hreflang` fr/en. Pas de `hreflang` tant que ces pages n'existent pas.

## Autorité (actions manuelles, sans faux profils ni liens achetés)
- Même nom (« Coinvera », « Coinvera LLC »), logo et description partout.
- Publier l'adresse, l'immatriculation et le responsable de Coinvera LLC sur `/a-propos` (informations à fournir).
- Profils officiels (LinkedIn, X) puis les ajouter dans `SOCIALS` (`lib/site.ts`).
- Fiche Google Business, annuaires fintech pertinents, fiches d'extensions WordPress.
- Articles invités et presse tech africaine ; avis clients réels sur des plateformes indépendantes.

## À faire à la main après déploiement
1. Google Search Console : envoyer `https://www.coinvera.me/sitemap.xml`, demander l'indexation des nouvelles pages.
2. Bing Webmaster Tools : importer depuis Search Console, envoyer le sitemap.
3. IndexNow : `node scripts/indexnow.mjs`.
4. Vercel / Cloudflare : vérifier qu'aucune règle pare-feu ou « bot protection » ne bloque les robots ci-dessus.
5. Vérifier que `caisse.coinvera.me` répond.
6. Mesurer les Core Web Vitals avec PageSpeed Insights (non mesurés ici).

## Positionnement de marque
Formule à répéter partout (site, profils, annuaires, articles) : **« Coinvera : paiements crypto sans KYC »** (encaissement par carte, retrait en crypto, sans KYC à l'inscription). Ne jamais promettre l'anonymat : une vérification peut être demandée (conditions, article 3).

## Contenus et backlinks sur ce créneau (à mener à la main)
- Article pilier : `/blog/coinvera-paiements-crypto-sans-kyc`.
- Annuaires de passerelles de paiement crypto et fintech africaine, avec la même formule.
- Fiches des plugins WordPress (lien vers `/woocommerce`).
- Articles invités : « être payé par carte depuis l'Afrique », « retirer ses ventes en USDT ».
- Profils officiels à créer puis à ajouter dans `SOCIALS` (`sameAs`).
- Jamais de liens achetés, de faux avis ni de faux profils.

## Décisions techniques
- `robots.txt` : seul `/dashboard` est interdit. `/admin` n'est pas nommé, `/api` reste lisible (des pages publiques le consultent), `/login` est en noindex (il doit rester lisible pour que la balise soit vue).
- `coinvera.me` est redirigé (308) vers `www.coinvera.me`, sauf `/api`.
- Mentions légales complètes : adresse, immatriculation et responsable à fournir.

