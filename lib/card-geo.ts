import { METHODS } from './fiat/methods';
import { listMethods } from './fiat/orders';
import { cardSettings } from './cards/settings';
import { scarabSettings, pricingOf } from './scarab/settings';
import { centsToUsd, customerFee } from './scarab/pricing';
// Informations lues dans les réglages réels au moment de l'affichage : les pages « carte virtuelle » n'annoncent jamais un moyen de paiement ou un tarif qui n'est pas actif.
export async function momoLive() { try { return (await listMethods()).enabled; } catch { return false; } }
export const operators = (cc: string) => METHODS.filter(m => m.cc === cc);
export const momoCountries = () => [...new Set(METHODS.map(m => m.cc))].map(cc => ({ cc, name: operators(cc)[0].country, names: operators(cc).map(m => m.name) }));
const fr = (n: number) => n.toFixed(2).replace('.', ',');
/** Lignes de tarifs des cartes actives (vide si le service est désactivé). */
export async function cardFees(): Promise<{ standard: string[]; pro: string[] }> {
  const [c, p] = await Promise.all([cardSettings(), scarabSettings()]);
  const standard = !c.enabled ? [] : [`Frais mensuels par carte ouverte : ${fr(c.monthlyFee)} $`, `Frais par paiement : ${fr(c.paymentFee)} $`, `Frais par paiement refusé : ${fr(c.declineFee)} $`, `Frais par vérification 3-D Secure : ${fr(c.threeDsFee)} $`, `Carte sans vérification d’identité, si proposée : renouvellement annuel de ${fr(c.annualFee)} $`, 'Frais de création et de recharge : total affiché avant confirmation'];
  const at = (kind: 'issue' | 'topup') => centsToUsd(customerFee(kind, 'standard', 2000, pricingOf(p)[kind])).replace('.', ',');
  const pro = !p.enabled ? [] : [`Exemple de création (catégorie standard, 20 $ placés sur la carte) : ${at('issue')} $ de frais`, `Exemple de recharge de 20 $ : ${at('topup')} $ de frais`, 'À partir du deuxième paiement refusé, le réseau carte facture des pénalités (voir les conditions d’utilisation)'];
  return { standard, pro };
}
