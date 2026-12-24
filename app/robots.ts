import { SITE } from '@/lib/site';
// Seul /dashboard (lien connu) est listé. L'administration n'est pas nommée (robots.txt est public), et /api reste lisible car des pages publiques le consultent ;
// les pages privées sont exclues des résultats par l'en-tête X-Robots-Tag ou la balise noindex (voir next.config).
// Robots de RECHERCHE (résultats et réponses citant le site) et robots d'ENTRAÎNEMENT des modèles sont listés à part.
// Pour refuser l'entraînement sans disparaître des réponses : remplacez `allow` par `disallow` sur la ligne TRAINING.
const SEARCH = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User'];
const TRAINING = ['GPTBot', 'ClaudeBot', 'Google-Extended'];
export default function robots() { return { rules: [{ userAgent: '*', allow: '/', disallow: '/dashboard' }, { userAgent: SEARCH, allow: '/', disallow: '/dashboard' }, { userAgent: TRAINING, allow: '/', disallow: '/dashboard' }], sitemap: SITE + '/sitemap.xml', host: SITE }; }
