import { headers } from 'next/headers';
// Manifeste de l'application « La caisse » (installable sur téléphone). Sur caisse.coinvera.me l'application démarre à la racine, sinon sous /caisse.
export async function GET() {
  const b = (((await headers()).get('host')) ?? '').toLowerCase().startsWith('caisse.') ? '' : '/caisse';
  return Response.json({ id: b + '/app', name: 'La caisse', short_name: 'La caisse', description: 'Commandes, paiements mobile money, relances et portefeuille pour vendeurs.', lang: 'fr', dir: 'ltr', start_url: b + '/app', scope: b + '/', display: 'standalone', orientation: 'portrait', background_color: '#F5F8F6', theme_color: '#0A9A6A', categories: ['business', 'finance'],
    icons: [{ src: '/caisse-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/caisse-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/caisse-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Nouvelle vente', url: b + '/app/vendre' }, { name: 'Commandes', url: b + '/app/commandes' }] }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });
}
