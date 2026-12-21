// Adresse publique de la caisse (sous-domaine). En l'absence de CAISSE_URL : caisse.coinvera.me.
export const CAISSE_URL = (process.env.CAISSE_URL ?? process.env.NEXT_PUBLIC_CAISSE_URL ?? 'https://caisse.coinvera.me').replace(/\/$/, '');
