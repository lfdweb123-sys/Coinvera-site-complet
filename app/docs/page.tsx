import { seo } from '@/lib/seo';
import { SeoBlock, Related } from '@/components/SeoBlock';
import { Header, Footer } from '@/components/Site';
import { SITE } from '@/lib/site';
import Docs from './Docs';
import { Ld } from '@/components/Ld';
export const metadata = seo({ title: 'Documentation API de paiement', description: 'Documentation de l’API REST Coinvera : authentification, requêtes signées, paiements par carte, webhooks, retraits USDT et exemples de code.', path: '/docs', keywords: ['documentation API paiement', 'API REST paiement par carte', 'webhooks signés', 'intégrer une passerelle de paiement', 'clés API test et production'] });
export default function P() { return <><Header base={SITE} /><Ld j={{ '@context': 'https://schema.org', '@type': 'TechArticle', headline: 'Documentation API de paiement Coinvera', url: SITE + '/docs', inLanguage: 'fr', author: { '@type': 'Organization', name: 'Coinvera', url: SITE }, publisher: { '@type': 'Organization', name: 'Coinvera LLC', url: SITE } }} /><SeoBlock path="/docs" figure={false} /><Docs /><Related path="/docs" /><Footer base={SITE} /></>; }
