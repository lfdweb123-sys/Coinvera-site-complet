// Fichiers joints aux messages : gardés 30 jours derrière une adresse impossible à deviner, le temps que l'opérateur les récupère.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { SITE } from '../site';
export const MEDIA_MAX = 680 * 1024;   // limite d'un document de base de données
export const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'audio/ogg', 'audio/mpeg', 'video/mp4', 'text/vcard'];
export async function saveMedia(uid: string, file: File) {
  if (!MEDIA_TYPES.includes(file.type) || !file.size || file.size > MEDIA_MAX) throw new HttpError(400, 'invalid_file');
  const id = crypto.randomBytes(24).toString('hex');
  await db.doc(`comms_media/${id}`).create({ merchantId: uid, type: file.type, data: Buffer.from(await file.arrayBuffer()).toString('base64'), createdAtMs: Date.now() });
  return `${SITE}/api/media/${id}`;
}
export async function purgeMedia(now = Date.now()) {
  const s = await db.collection('comms_media').where('createdAtMs', '<', now - 37 * 86_400_000).limit(100).get();   // au-delà du plus long envoi programmé (35 jours)
  await Promise.all(s.docs.map(d => d.ref.delete()));
}
