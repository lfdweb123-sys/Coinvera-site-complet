import { db } from './firebase-admin';
// Nom de l'acheteur (profil du compte) : dernier recours pour le nom affiché sur le visuel de la carte quand ni le titulaire vérifié ni le prestataire n'en fournissent.
export async function buyerName(uid: string): Promise<string | null> {
  try { const m = (await db.doc(`merchants/${uid}`).get()).data(); return String(m?.fullName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || null; } catch { return null; }
}
