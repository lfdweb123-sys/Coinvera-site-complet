import crypto from 'node:crypto';
import { adminAuth } from './firebase-admin';
import { HttpError } from './auth';
import { checkCode, issueCode } from './codes';
import { createMerchantProfile } from './merchant-profile';
// Inscription par e-mail STRICTE : aucun compte (ni utilisateur Firebase, ni profil marchand) n'existe tant que le code reçu par e-mail n'a pas été validé.
// 1) startSignup envoie un code à l'adresse (rien n'est créé) ; 2) completeSignup vérifie le code PUIS crée le compte, déjà marqué comme vérifié.
// Le mot de passe n'est jamais stocké : le navigateur le renvoie à l'étape 2, il est transmis directement à Firebase.
export const normEmail = (e: string) => e.trim().toLowerCase();
export const signupKey = (email: string) => 'signup_' + crypto.createHash('sha256').update(normEmail(email)).digest('hex').slice(0, 32);
async function taken(email: string) { try { await adminAuth.getUserByEmail(email); return true; } catch (e: any) { if (e?.code === 'auth/user-not-found') return false; throw e; } }
export async function startSignup(p: { email: string; fullName: string }) {
  const email = normEmail(p.email); if (await taken(email)) throw new HttpError(409, 'email_in_use');
  await issueCode(signupKey(email), 'verify', email, p.fullName);   // 60 s entre deux envois, 5 par heure, valable 10 min, 5 essais
}
export async function completeSignup(p: { email: string; code: string; password: string; fullName: string; company: string }) {
  const email = normEmail(p.email); await checkCode(signupKey(email), 'verify', p.code);   // le code est consommé ici
  if (await taken(email)) throw new HttpError(409, 'email_in_use');
  const u = await adminAuth.createUser({ email, password: p.password, displayName: p.fullName, emailVerified: true });
  try { await createMerchantProfile(u.uid, email, p.fullName, p.company, { emailVerified: true }); }
  catch (e) { await adminAuth.deleteUser(u.uid).catch(() => {}); throw e; }   // pas de compte à moitié créé
  return { uid: u.uid };
}
