import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from './firebase-admin';
// Crée le profil marchand et ses documents associés (idempotent). Rôle toujours « merchant » : l'admin n'est attribuable que par script serveur.
// Appelée uniquement pour une adresse e-mail déjà prouvée (code validé à l'inscription, ou fournisseur Google/GitHub qui l'a vérifiée).
export async function createMerchantProfile(uid: string, email: string, fullName: string, company: string, o: { emailVerified?: boolean } = {}) {
  const ref = db.doc(`merchants/${uid}`); if ((await ref.get()).exists) return false;
  const now = FieldValue.serverTimestamp(), batch = db.batch();
  batch.set(ref, { email, fullName, company, merchantCode: 'M-' + crypto.randomBytes(5).toString('hex').toUpperCase(), status: 'active', ...(o.emailVerified ? { emailVerified: true } : {}), createdAt: now, updatedAt: now });
  batch.set(db.doc(`merchant_settings/${uid}`), { webhookUrl: null, webhookSecret: 'whsec_' + crypto.randomBytes(24).toString('hex'), createdAt: now });
  batch.set(db.doc(`api_activations/${uid}`), { activated: false, trialsUsed: 0, createdAt: now });
  batch.set(db.doc(`balances/${uid}`), { available: 0, reserved: 0, totalReceived: 0, totalWithdrawn: 0, feesPaid: 0, updatedAt: now });
  await batch.commit(); return true;
}
