// Pièces jointes : type vérifié sur le contenu (pas sur le nom), chiffrées (AES-256-GCM) puis découpées en morceaux dans la base, jamais publiques.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
export const FILE_MAX = 4 * 1024 * 1024, FILES_PER_ORDER = 40;
const CHUNK = 800_000;
export type FileMeta = { id: string; key: string; name: string; mime: string; size: number; chunks: number; by: 'client' | 'admin'; atMs: number };
const key = () => Buffer.from(process.env.API_SECRET_ENC_KEY!, 'hex');
export function sniff(b: Buffer): string | null {
  if (b.length > 4 && b.subarray(0, 4).toString() === '%PDF') return 'application/pdf';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}
const chunkRef = (orderId: string, fileId: string, i: number) => db.doc(`formation_chunks/${orderId}_${fileId}_${i}`);
export async function storeFile(orderId: string, slot: string, name: string, data: Buffer, by: 'client' | 'admin'): Promise<FileMeta> {
  if (!data.length || data.length > FILE_MAX) throw new HttpError(413, 'formation_file_size');
  const mime = sniff(data); if (!mime) throw new HttpError(400, 'formation_file_type');
  const id = crypto.randomBytes(9).toString('hex'), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const sealed = Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]), chunks = Math.ceil(sealed.length / CHUNK);
  for (let i = 0; i < chunks; i++) await chunkRef(orderId, id, i).set({ orderId, data: sealed.subarray(i * CHUNK, (i + 1) * CHUNK) });
  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/jpeg' ? 'jpg' : 'png';
  const base = name.replace(/\.[^.]*$/, '').normalize('NFD').replace(/[^\w \-]+/g, '').trim().slice(0, 60) || 'document';
  return { id, key: slot, name: `${base}.${ext}`, mime, size: data.length, chunks, by, atMs: Date.now() };
}
export async function readFile(orderId: string, m: FileMeta): Promise<Buffer> {
  const parts: Buffer[] = [];
  for (let i = 0; i < m.chunks; i++) { const d = (await chunkRef(orderId, m.id, i).get()).data(); if (!d) throw new HttpError(404, 'not_found'); parts.push(Buffer.from(d.data)); }
  const all = Buffer.concat(parts), de = crypto.createDecipheriv('aes-256-gcm', key(), all.subarray(0, 12)); de.setAuthTag(all.subarray(all.length - 16));
  return Buffer.concat([de.update(all.subarray(12, all.length - 16)), de.final()]);
}
export async function deleteFile(orderId: string, m: FileMeta) { for (let i = 0; i < m.chunks; i++) await chunkRef(orderId, m.id, i).delete(); }
