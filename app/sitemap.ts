import { SITE } from '@/lib/site';
import { POSTS } from '@/lib/blog';
import { SEO_IMAGES, imgId, postImage } from '@/lib/seo-images';
// Pages publiques indexables uniquement (login, mot de passe oublié et vérification d'e-mail sont en noindex).
// lastModified : date de la dernière modification réelle du contenu (à mettre à jour quand une page change), jamais « maintenant » à chaque requête.
const LAST = new Date('2026-12-17');
const PAGES: [string, number, 'weekly' | 'monthly' | 'yearly'][] = [['', 1, 'weekly'], ['/pricing', .9, 'monthly'], ['/features', .8, 'monthly'], ['/woocommerce', .8, 'monthly'], ['/cartes', .8, 'monthly'], ['/proxnum', .8, 'monthly'], ['/esim', .8, 'monthly'], ['/plugins', .8, 'monthly'], ['/dons', .7, 'monthly'], ['/factures', .7, 'monthly'], ['/abonnements', .7, 'monthly'], ['/billetterie', .7, 'monthly'], ['/anti-fraude', .7, 'monthly'], ['/relances-whatsapp', .7, 'monthly'], ['/facturation-electronique', .7, 'monthly'], ['/retours', .7, 'monthly'], ['/paiement-livraison', .7, 'monthly'], ['/couverture', .7, 'monthly'], ['/numeros-virtuels', .7, 'monthly'], ['/paiement-en-plusieurs-fois', .7, 'monthly'], ['/register', .6, 'monthly'], ['/blog', .7, 'weekly'], ['/helpcenter', .6, 'monthly'], ['/contact', .5, 'yearly'], ['/status', .3, 'weekly'], ['/terms', .3, 'yearly'], ['/privacy', .3, 'yearly'], ['/refund-policy', .3, 'yearly']];
export default function sitemap() {
  return [...PAGES.map(([p, priority, changeFrequency]) => { const id = imgId(p || '/'); return { url: SITE + p, lastModified: LAST, changeFrequency, priority, ...(p && !SEO_IMAGES[p.slice(1)] ? {} : { images: [`${SITE}/img/seo/${id}.jpg`] }) }; }),
    ...POSTS.map(p => ({ url: SITE + '/blog/' + p.slug, lastModified: new Date(p.date), changeFrequency: 'monthly' as const, priority: 0.6, images: [SITE + postImage(p.slug, p.title).og.url] }))];
}
