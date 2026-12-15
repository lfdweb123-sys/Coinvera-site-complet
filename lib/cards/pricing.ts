// Modèle de coûts CryptoInfra (USD) et tarifs Coinvera proposés pour que les clients couvrent tous les frais.
// Pur (sans accès base) : utilisable côté serveur comme dans la page admin.
export const CI_COSTS = {
  fundingPct: 1.4,        // recharge de carte : 1,4 % (+ frais réseau, repris en direct dans le devis)
  walletRechargePct: 1.5, // recharge du portefeuille du programme
  monthlyWallet: 1,       // par carte ouverte, tous les 30 jours
  monthlyNetwork: 0.3,    // par carte utilisée dans les 30 derniers jours
  paymentWallet: 0.25, paymentNetwork: 0.25, // par paiement / refus / contrôle 3-D Secure
};
// Marges proposées : émission 6 $ + 3 % (couvre ~3 mois de frais mensuels), recharge 1,50 $ + 5 % (frais 1,5 % du portefeuille + usage).
export const CARD_PROPOSED = { issueFlat: 6, issueBps: 300, loadFlat: 1.5, loadBps: 500 };
export type Scenario = { load: number; payments: number; months: number };
// Coût CryptoInfra non repris dans le devis en direct (portefeuille + mensuel + usage) vs marge perçue sur ce scénario.
export function coverage(m: { issueFlat: number; issueBps: number; loadFlat: number; loadBps: number }, sc: Scenario) {
  const c = CI_COSTS;
  const cost = sc.load * c.walletRechargePct / 100 + sc.months * (c.monthlyWallet + c.monthlyNetwork) + sc.payments * (c.paymentWallet + c.paymentNetwork);
  const revenue = m.issueFlat + sc.load * m.issueBps / 10000 + m.loadFlat + sc.load * m.loadBps / 10000;
  return { cost, revenue, net: revenue - cost };
}
