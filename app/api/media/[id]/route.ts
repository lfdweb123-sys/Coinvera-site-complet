import { db } from '@/lib/firebase-admin';
// Adresse publique (identifiant aléatoire) : l'opérateur télécom doit pouvoir lire la pièce jointe.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params; if (!/^[0-9a-f]{48}$/.test(id)) return new Response('not found', { status: 404 });
  const d = (await db.doc(`comms_media/${id}`).get()).data(); if (!d) return new Response('not found', { status: 404 });
  return new Response(Buffer.from(d.data, 'base64'), { headers: { 'Content-Type': d.type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=3600' } });
}
