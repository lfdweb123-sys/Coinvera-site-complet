import { METHODS, type Method } from '../fiat/methods';
import type { FiatCur } from '../fiat/quote';
// La caisse n'accepte que les pays pris en charge par FeexPay, avec les moyens de paiement qu'elle sait gérer :
// mobile money « push » (le client valide sur son téléphone), mobile money avec code OTP, et virement bancaire (Nigéria).
// Tous les moyens FeexPay sont proposés : mobile money (push, OTP, Coris, B-MO), virement et Pay with Bank (Nigéria), et carte bancaire (pays en FCFA).
export const SUPPORTED_FLOWS = ['push', 'otp', 'coris', 'bmo', 'bank_transfer', 'bank_redirect'] as const;
const cardOf = (m: Method): Method => ({ id: 'card', cc: m.cc, country: m.country, name: 'Carte bancaire (Visa, Mastercard)', cur: 'XOF', label: 'FCFA', flow: 'card', min: 100, max: 2_000_000, dial: m.dial, digits: m.digits, returnUrl: true });
export const caisseMethods = (cc: string): Method[] => { const b = METHODS.filter(m => m.cc === cc && (SUPPORTED_FLOWS as readonly string[]).includes(m.flow)); return b.length && b[0].cur === 'XOF' ? [...b, cardOf(b[0])] : b; };
export const caisseMethodById = (cc: string, id: string) => caisseMethods(cc).find(m => m.id === id);
export type CountryInfo = { cc: string; name: string; cur: FiatCur; label: 'FCFA' | 'NGN'; dial: string | null };
export const COUNTRIES: CountryInfo[] = [...new Set(METHODS.map(m => m.cc))].filter(cc => caisseMethods(cc).length).map(cc => { const m = caisseMethods(cc)[0]; return { cc, name: m.country, cur: m.cur, label: m.label, dial: m.dial ?? null }; });
export const countryOf = (cc: string) => COUNTRIES.find(c => c.cc === cc);
export type PlanId = 'essentiel' | 'pro' | 'business';
export type Plan = { id: PlanId; name: string; usd: number; orders: number | null; products: number | null; pitch: string };
// Aucun accès gratuit : un abonnement actif est obligatoire pour créer des commandes, des produits et recevoir des paiements de clients via le catalogue.
export const PLANS: Plan[] = [
  { id: 'essentiel', name: 'Essentiel', usd: 4, orders: 100, products: 30, pitch: 'Pour démarrer : 100 commandes par mois, 30 produits.' },
  { id: 'pro', name: 'Pro', usd: 9, orders: 600, products: 300, pitch: 'Pour une boutique active : 600 commandes par mois, 300 produits.' },
  { id: 'business', name: 'Business', usd: 19, orders: null, products: null, pitch: 'Sans limite de commandes ni de produits.' },
];
export const planOf = (id: unknown) => PLANS.find(p => p.id === id);
export const SUB_DAYS = 30;
export const WITHDRAW_MIN: Record<FiatCur, number> = { XOF: 1000, NGN: 2000 };
export const ORDER_MAX: Record<FiatCur, number> = { XOF: 1_500_000, NGN: 5_000_000 };
export const ORDER_MIN: Record<FiatCur, number> = { XOF: 100, NGN: 200 };
export const PAY_VALID_MS = 30 * 60_000, WATCH_MS = 24 * 3600_000;
export const DEFAULT_COMMISSION_BPS = 200;   // 2 % payés par le CLIENT (jamais par le marchand), en plus des frais de l'opérateur
export const DEFAULT_WITHDRAW_FEE_BPS = 200;   // frais de retrait payés par le MARCHAND (déduits de son portefeuille), réglables dans l'administration
export const withdrawFee = (net: number, bps: number) => Math.ceil((net * bps) / 10_000);
export const CAISSE_FEE_BPS = 300;           // frais FeexPay retenus sur l'encaissement : saisis ici si fiat_settings n'existe pas
/** Montant que le client paie pour que le marchand reçoive EXACTEMENT `total` : total + notre commission, majorés des frais retenus par l'opérateur. */
export const customerPays = (total: number, commissionBps: number, feeBps: number) => Math.ceil((total * (10_000 + commissionBps)) / (10_000 - feeBps));
export const feeOf = (total: number, commissionBps: number, feeBps: number) => customerPays(total, commissionBps, feeBps) - total;
export const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
