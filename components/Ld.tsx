import { SITE } from '@/lib/site';
export const Ld = ({ j }: { j: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(j).replace(/</g, '\\u003c') }} />;
export const Crumbs = ({ name, path }: { name: string; path: string }) => <Ld j={{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Accueil', SITE], [name, SITE + path]].map(([n, item], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item })) }} />;
