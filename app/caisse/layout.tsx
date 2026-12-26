import './caisse.css';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { BaseProvider } from '@/lib/caisse/ui';
const isCaisseHost = async () => (((await headers()).get('host')) ?? '').toLowerCase().startsWith('caisse.');
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#0A9A6A' }, { media: '(prefers-color-scheme: dark)', color: '#09120F' }] };
export async function generateMetadata(): Promise<Metadata> {
  const base = (await isCaisseHost()) ? '' : '/caisse';
  return { title: { absolute: 'La caisse : encaissez vos clients par mobile money', template: '%s · La caisse' }, description: 'Commandes, liens de paiement mobile money, relances et portefeuille pour les vendeurs WhatsApp. Application installable sur téléphone.',
    manifest: base + '/manifest', applicationName: 'La caisse', appleWebApp: { capable: true, title: 'La caisse', statusBarStyle: 'default' }, icons: { icon: '/caisse-icon-192.png', apple: '/caisse-icon-192.png' }, robots: { index: true, follow: true } };
}
export default async function CaisseLayout({ children }: { children: React.ReactNode }) { return <BaseProvider base={(await isCaisseHost()) ? '' : '/caisse'}><div className="cx">{children}</div></BaseProvider>; }
