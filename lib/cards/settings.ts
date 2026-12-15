import { db } from '../firebase-admin';
import { bps, toUnits } from '../money';
import { CARD_PROPOSED } from './pricing';
// Réglages du module cartes (collection à part). `enabled` est faux par défaut : rien n'est proposé tant que l'administrateur n'a pas activé le service.
// Marges par défaut (voir pricing.ts) : les frais d'émission et de recharge du devis CryptoInfra sont repris en direct ; la marge couvre en plus la recharge du portefeuille (1,5 %), les frais mensuels (1 $ + 0,30 $) et d'usage (0,25 $ + 0,25 $ par paiement).
// refundAdvance : à la fermeture effective d'une carte, l'utilisateur est crédité tout de suite sur une estimation fiable ; l'écart est réglé à l'arrivée du remboursement réel.
export const CARD_DEFAULTS = { enabled: false, refundAdvance: true, ...CARD_PROPOSED,
  // Alimentation automatique du portefeuille du programme depuis Bybit (lib/cards/refill.ts) : activée, avec plafonds.
  refillAuto: true, refillMin: 25, refillMax: 300, refillDaily: 1500, refillBuffer: 1 };
export type CardSettings = typeof CARD_DEFAULTS;
export async function cardSettings(): Promise<CardSettings> {
  try { return { ...CARD_DEFAULTS, ...((await db.doc('card_settings/config').get()).data() ?? {}) }; } catch { return { ...CARD_DEFAULTS }; }
}
// Marge Coinvera (en unités 1e-6 USD), ajoutée au total facturé par le prestataire. issue : sur le solde d'ouverture ; topup : sur le montant rechargé.
// `privacy` : carte sans KYC (confidentialité), tarifée à part de la carte avec KYC.
export const markupOf = (s: CardSettings, kind: 'issue' | 'topup', amountUnits: number, privacy = false) =>
  kind === 'issue' ? (privacy ? toUnits(s.privacyIssueFlat) + bps(amountUnits, s.privacyIssueBps) : toUnits(s.issueFlat) + bps(amountUnits, s.issueBps)) : toUnits(s.loadFlat) + bps(amountUnits, s.loadBps);
