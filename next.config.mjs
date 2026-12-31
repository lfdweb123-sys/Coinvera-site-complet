// En-têtes de sécurité. La politique de sécurité du contenu (CSP, avec jeton par requête) est posée par proxy.ts.
const headers = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },   // popups de connexion (Google) conservés
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];
export default { poweredByHeader: false, async redirects() { return [{ source: '/:path((?!api/).*)', has: [{ type: 'host', value: 'coinvera.me' }], destination: 'https://www.coinvera.me/:path', permanent: true }, ...[['/faq', '/helpcenter'], ['/about', '/a-propos'], ['/a-propos-de-nous', '/a-propos'], ['/tarifs', '/pricing'], ['/messagerie-whatsapp', '/sms-sortants'], ['/dashboard/messagerie-whatsapp', '/dashboard/envoi-sms']].map(([source, destination]) => ({ source, destination, permanent: true }))]; }, async headers() { return [{ source: '/(.*)', headers }, { source: '/api/(.*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] }, { source: '/img/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }] },
    // Micro : autorisé seulement dans l'espace client (appels traduits), jamais sur les autres pages.
    { source: '/dashboard/:path*', headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()' }] },
    // Pages privées : pas d'indexation (c'est cet en-tête, et non robots.txt, qui les garde hors des moteurs de recherche — robots.txt ne doit pas révéler leurs chemins).
    ...['/admin/:path*', '/dashboard/:path*', '/api/:path*', '/verification'].map(source => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }))]; } };
