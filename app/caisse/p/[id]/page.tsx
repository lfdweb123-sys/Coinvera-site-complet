import type { Metadata } from 'next';
import { db } from '@/lib/firebase-admin';
import Pay from './client';
// Page de paiement d'un client : le nom de la boutique, jamais celui du site, et pas d'indexation (lien privé).
async function shopName(id: string) { try { if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) return null; const o = (await db.doc(`caisse_orders/${id}`).get()).data(); if (!o) return null; const s = (await db.doc(`caisse_shops/${o.shopId}`).get()).data(); return s ? String(s.name) : null; } catch { return null; } }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const n = await shopName((await params).id); return { title: { absolute: n ? `Paiement · ${n}` : 'Paiement' }, applicationName: n ?? undefined, robots: { index: false, follow: false }, openGraph: { title: n ? `Paiement chez ${n}` : 'Paiement', siteName: n ?? undefined } };
}
export default function Page({ params }: { params: Promise<{ id: string }> }) { return <Pay params={params} />; }
