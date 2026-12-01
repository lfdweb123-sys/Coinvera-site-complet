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
async function lookup(email: string) { try { return await adminAuth.getUserByEmail(email); } catch (e: any) { if (e?.code === 'auth/user-not-found') return null; throw e; } }
// Compte existant créé par Google/GitHub (aucun mot de passe) : l'adresse peut recevoir une connexion par mot de passe SUR LE MÊME COMPTE, après preuve par code e-mail.
// Prudence : sans liste de fournisseurs lisible, ou si un mot de passe existe déjà, ou si le compte est désactivé, on ne relie rien.
const linkable = (u: any) => !!u && !u.disabled && Array.isArray(u.providerData) && u.providerData.length > 0 && !u.providerData.some((x: any) => x?.providerId === 'password');
export async function startSignup(p: { email: string; fullName: string }) {
  const email = normEmail(p.email), u = await lookup(email); if (u && !linkable(u)) throw new HttpError(409, 'email_in_use');   // lié (Google/GitHub) : même réponse, le code prouve la propriété de l'adresse
  await issueCode(signupKey(email), 'verify', email, p.fullName);   // 60 s entre deux envois, 5 par heure, valable 10 min, 5 essais
}
export async function completeSignup(p: { email: string; code: string; password: string; fullName: string; company: string }) {
  const email = normEmail(p.email); await checkCode(signupKey(email), 'verify', p.code);   // le code est consommé ici
  const ex = await lookup(email);
  if (ex) {   // connexion par e-mail ajoutée au compte Google/GitHub existant : même uid, mêmes données, aucun nouveau compte
    if (!linkable(ex)) throw new HttpError(409, 'email_in_use');
    await adminAuth.updateUser(ex.uid, { password: p.password, emailVerified: true });
    await createMerchantProfile(ex.uid, email, ex.displayName || p.fullName, p.company, { emailVerified: true });   // idempotent : ne fait rien si le profil existe
    return { uid: ex.uid, linked: true };
  }
  const u = await adminAuth.createUser({ email, password: p.password, displayName: p.fullName, emailVerified: true });
  try { await createMerchantProfile(u.uid, email, p.fullName, p.company, { emailVerified: true }); }
  catch (e) { await adminAuth.deleteUser(u.uid).catch(() => {}); throw e; }   // pas de compte à moitié créé
  return { uid: u.uid, linked: false };
}
