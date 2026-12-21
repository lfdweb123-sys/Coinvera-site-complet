import { METHODS, type Method } from '../fiat/methods';
import type { FiatCur } from '../fiat/quote';
// La caisse n'accepte que les pays pris en charge par FeexPay, avec les moyens de paiement qu'elle sait gérer :
// mobile money « push » (le client valide sur son téléphone), mobile money avec code OTP, et virement bancaire (Nigéria).
// Les moyens à deux étapes (Coris, B-MO) et la redirection bancaire ne sont pas proposés ici.
export const SUPPORTED_FLOWS = ['push', 'otp', 'bank_transfer'] as const;
export const caisseMethods = (cc: string): Method[] => METHODS.filter(m => m.cc === cc && (SUPPORTED_FLOWS as readonly string[]).includes(m.flow));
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
export const CAISSE_FEE_BPS = 300;           // frais FeexPay retenus sur l'encaissement : saisis ici si fiat_settings n'existe pas
/** Montant que le client paie pour que le marchand reçoive EXACTEMENT `total` : total + notre commission, majorés des frais retenus par l'opérateur. */
export const customerPays = (total: number, commissionBps: number, feeBps: number) => Math.ceil((total * (10_000 + commissionBps)) / (10_000 - feeBps));
export const feeOf = (total: number, commissionBps: number, feeBps: number) => customerPays(total, commissionBps, feeBps) - total;
export const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
