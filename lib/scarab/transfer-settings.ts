import { db } from '../firebase-admin';
// Réglages des transferts internationaux. `enabled` est faux par défaut : rien n'est proposé tant que l'administrateur n'a pas activé le service.
// Marge Coinvera ajoutée AU-DESSUS des frais du réseau de transfert, payée par l'expéditeur : fixe (USD) + pourcentage (points de base) du total.
export const TRANSFER_DEFAULTS = { enabled: false, flat: 1, bps: 250 };
export type TransferSettings = typeof TRANSFER_DEFAULTS;
// Plancher non désactivable : 1,5 % = environ 0,5 % perdu à l'alimentation du portefeuille (conversion) + 1 % de bénéfice net au minimum.
export const FLOOR_BPS = 150;
export async function transferSettings(): Promise<TransferSettings> {
  try { return { ...TRANSFER_DEFAULTS, ...((await db.doc('transfer_settings/config').get()).data() ?? {}) }; } catch { return { ...TRANSFER_DEFAULTS }; }
}
const ceil = (n: number) => Math.ceil(n - 1e-9);
// En centimes. `costMinor` = montant + frais du réseau (ce que notre portefeuille paie réellement).
export function transferMargin(costMinor: number, s: Pick<TransferSettings, 'flat' | 'bps'>) {
  return Math.max(Math.round(Number(s.flat) * 100) + ceil(costMinor * Number(s.bps) / 10_000), ceil(costMinor * FLOOR_BPS / 10_000));
}
