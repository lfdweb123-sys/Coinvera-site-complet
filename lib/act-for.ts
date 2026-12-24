import { db } from './firebase-admin';

// « Vente pour un client » : un administrateur (double authentification) achète au nom d'un client qui l'a payé directement.
// Seules les routes d'achat listées ici acceptent l'en-tête x-act-for. Les données sensibles du client (numéro de carte, code de carte,
// gel, fermeture, retraits, réglages) n'y figurent pas : elles restent réservées au client.
const ALLOWED: [string[], RegExp][] = [
  [['GET'], /^\/api\/balance$/],
  [['GET'], /^\/api\/cards(\/(products|holder|kyc|deposits|pay-orders|orders(\/[^/]+)?))?$/],
  [['POST'], /^\/api\/cards\/(quote|orders|holder|kyc)$/],
  [['GET'], /^\/api\/scarab(\/(products|customer|reserve|deposits|pay-orders|orders(\/[^/]+)?))?$/],
  [['POST', 'PUT'], /^\/api\/scarab\/(quote|orders|customer)$/],
  [['GET', 'POST', 'PATCH', 'DELETE'], /^\/api\/(esim|numbers|smspva|proxnum)(\/[A-Za-z0-9_-]+)*$/],
];
export const actAllowed = (method: string, path: string) => ALLOWED.some(([m, re]) => m.includes(method) && re.test(path));
/** Profil du client visé, ou null si la vente en son nom est impossible (compte absent, suspendu, verrouillé, ou administrateur). */
export async function actTarget(id: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || (await db.doc(`admins/${id}`).get()).exists) return null;
  const m = (await db.doc(`merchants/${id}`).get()).data();
  return m && m.status === 'active' && !m.securityLock ? (m as Record<string, any>) : null;
}
