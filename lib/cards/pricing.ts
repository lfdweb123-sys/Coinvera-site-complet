// Modèle de coûts CryptoInfra (USD) et tarifs Coinvera par défaut : les clients couvrent TOUS les frais.
// Pur (sans accès base) : utilisable côté serveur comme dans la page admin.
//
// Règles CryptoInfra reprises :
//  · émission carte avec KYC : 5 $ une fois · carte sans KYC (« confidentialité ») : 150 $ par an, renouvelable
//  · recharge de carte : 1,4 % + frais réseau · recharge du portefeuille du programme : 1,5 %
//  · fermeture : 10 $ (déjà déduite du remboursement) · mois d'une carte ouverte : 1 $ (portefeuille) + 0,30 $ (réseau, carte utilisée dans les 30 jours)
//  · paiement, refus, contrôle 3-D Secure : 0,25 $ (portefeuille) + 0,25 $ (réseau) · Apple Pay 0,35 % · Google/Samsung Pay 0,25 % · déblocage : 2 $
// Les frais prélevés sur la carte elle-même (réseau) sont déjà supportés par le solde de la carte : Coinvera ne refacture que la part du portefeuille.
export const CI_COSTS = {
  fundingPct: 1.4, walletRechargePct: 1.5,
  monthlyWallet: 1, monthlyNetwork: 0.3,
  paymentWallet: 0.25, paymentNetwork: 0.25,
  applePayBps: 35, googlePayBps: 25, unblock: 2, annualPrivacy: 150, issueKyc: 5,
};
// Tarifs par défaut. Marges : émission (KYC / sans KYC) et recharge ; frais récurrents refacturés (coût + petite marge).
export const CARD_PROPOSED = {
  issueFlat: 2, issueBps: 250,                 // carte avec KYC : s'ajoute aux 5 $ d'émission lus en direct chez CryptoInfra
  privacyIssueFlat: 5, privacyIssueBps: 250,   // carte sans KYC : s'ajoute aux 150 $ de la première année lus en direct
  loadFlat: 0.5, loadBps: 300,                 // recharge : couvre le 1,5 % du portefeuille du programme + marge
  monthlyFee: 1.2, annualFee: 155,             // par carte ouverte tous les 30 jours · renouvellement annuel d'une carte sans KYC (150 $ + 5 $)
  paymentFee: 0.3, declineFee: 0.3, threeDsFee: 0.3, // part portefeuille de chaque paiement, refus ou contrôle 3-D Secure
  applePayBps: 40, googlePayBps: 30, unblockFee: 2.5,
  feeGraceDays: 7,
};
export type Scenario = { load: number; payments: number; months: number; privacy?: boolean };
type M = Pick<typeof CARD_PROPOSED, 'issueFlat' | 'issueBps' | 'privacyIssueFlat' | 'privacyIssueBps' | 'loadFlat' | 'loadBps' | 'monthlyFee' | 'annualFee' | 'paymentFee'>;
// Coût CryptoInfra non repris dans le devis en direct vs montants perçus (marges + frais récurrents refacturés) sur un scénario d'usage.
export function coverage(m: Partial<M> & Record<string, any>, sc: Scenario) {
  const c = CI_COSTS, p = { ...CARD_PROPOSED, ...m } as typeof CARD_PROPOSED;
  const years = Math.max(0, Math.floor(sc.months / 12));
  const cost = sc.load * c.walletRechargePct / 100 + sc.months * c.monthlyWallet + sc.payments * c.paymentWallet + (sc.privacy ? years * c.annualPrivacy : 0);
  const issue = sc.privacy ? p.privacyIssueFlat + sc.load * p.privacyIssueBps / 10000 : p.issueFlat + sc.load * p.issueBps / 10000;
  const revenue = issue + p.loadFlat + sc.load * p.loadBps / 10000 + sc.months * p.monthlyFee + sc.payments * p.paymentFee + (sc.privacy ? years * p.annualFee : 0);
  return { cost, revenue, net: revenue - cost };
}
