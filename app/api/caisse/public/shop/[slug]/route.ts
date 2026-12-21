import { db } from '@/lib/firebase-admin';
import { fail, HttpError } from '@/lib/auth';
import { ipOf, rateLimit } from '@/lib/ratelimit';
import { hasFeature } from '@/lib/caisse/config';
import { subActive, type Shop } from '@/lib/caisse/shop';
// Catalogue public d'une boutique : nom, produits actifs et prix. Aucune autre donnée du marchand.
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try { const slug = (await ctx.params).slug; if (!/^[a-z0-9-]{1,40}$/.test(slug)) throw new HttpError(404, 'not_found'); await rateLimit('csshop_' + ipOf(req), 120, 60);
    const u = (await db.doc(`caisse_slugs/${slug}`).get()).data(); if (!u) throw new HttpError(404, 'not_found'); const s = (await db.doc(`caisse_shops/${u.uid}`).get()).data() as Shop | undefined; if (!s || s.status !== 'active') throw new HttpError(404, 'not_found');
    const products = (await db.collection('caisse_products').where('shopId', '==', u.uid).where('active', '==', true).limit(300).get()).docs.map(d => ({ id: d.id, name: d.data().name, price: d.data().price })).sort((a, b) => a.name.localeCompare(b.name));
    const brand = hasFeature(s.plan, 'brand') && subActive(s);
    return Response.json({ brandColor: brand ? s.brandColor ?? null : null, welcome: brand ? s.welcome ?? null : null, name: s.name, cc: s.cc, cur: s.cur, label: s.cur === 'XOF' ? 'FCFA' : 'NGN', open: s.catalogOpen !== false && subActive(s), products });
  } catch (e) { return fail(e); }
}
