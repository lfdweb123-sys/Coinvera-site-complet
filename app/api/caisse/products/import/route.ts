import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { HttpError } from '@/lib/auth';
import { requireFeature, guard } from '@/lib/caisse/shop';
import { rateLimit } from '@/lib/ratelimit';
import { parseProducts } from '@/lib/caisse/import';
// Import de produits en masse (formules Pro et Business) : un produit par ligne, « Nom - prix » (le format d'une liste copiée depuis WhatsApp). aperçu = true : renvoie seulement ce qui serait créé.
export const POST = guard(async req => {
  const a = await requireFeature(req, 'import'); await rateLimit('csimp_' + a.uid, 20, 3600);
  const b = z.object({ text: z.string().max(60_000), preview: z.boolean().optional() }).parse(await req.json()); const items = parseProducts(b.text).slice(0, 200);
  if (!items.length) throw new HttpError(400, 'caisse_import_empty'); if (b.preview) return Response.json({ items });
  const batch = db.batch(); const now = Date.now(); for (const p of items) batch.set(db.doc(`caisse_products/${crypto.randomBytes(8).toString('base64url')}`), { shopId: a.uid, name: p.name, price: p.price, active: true, createdAt: now });
  await batch.commit(); return Response.json({ created: items.length }, { status: 201 });
});
