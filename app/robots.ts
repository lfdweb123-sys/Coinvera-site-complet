import { SITE } from '@/lib/site';
// Aucun chemin privé n'est listé ici (robots.txt est public) : les pages privées sont exclues par l'en-tête X-Robots-Tag (voir next.config).
// Robots de RECHERCHE (résultats et réponses citant le site) et robots d'ENTRAÎNEMENT des modèles sont listés à part.
// Pour refuser l'entraînement sans disparaître des réponses : remplacez `allow` par `disallow` sur la ligne TRAINING.
const SEARCH = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User'];
const TRAINING = ['GPTBot', 'ClaudeBot', 'Google-Extended'];
export default function robots() { return { rules: [{ userAgent: '*', allow: '/' }, { userAgent: SEARCH, allow: '/' }, { userAgent: TRAINING, allow: '/' }], sitemap: SITE + '/sitemap.xml', host: SITE }; }
