import type { Metadata } from 'next';
import { db } from '@/lib/firebase-admin';
import Catalogue from './client';
// Le lien d'un catalogue affiche le nom de la boutique (onglet, aperçu WhatsApp), pas celui du site.
async function shopName(slug: string) { try { if (!/^[a-z0-9-]{1,40}$/.test(slug)) return null; const u = (await db.doc(`caisse_slugs/${slug}`).get()).data(); if (!u) return null; const s = (await db.doc(`caisse_shops/${u.uid}`).get()).data(); return s && s.status === 'active' ? String(s.name) : null; } catch { return null; } }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const n = await shopName((await params).slug); if (!n) return { title: { absolute: 'Boutique' }, robots: { index: false } };
  return { title: { absolute: n }, description: `Commandez chez ${n} et payez en ligne par mobile money ou carte.`, applicationName: n, openGraph: { title: n, siteName: n, description: `Commandez chez ${n} et payez en ligne.`, type: 'website' }, twitter: { card: 'summary', title: n }, appleWebApp: { title: n } };
}
export default function Page({ params }: { params: Promise<{ slug: string }> }) { return <Catalogue params={params} />; }
