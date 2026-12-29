import { db } from '../firebase-admin';
import { dec } from '../apikey';

// Domaines et e-mail professionnel. Jeton chiffré, jamais envoyé au navigateur. Rien n'est ouvert sans l'attestation d'autorisation de revente.
export type MailPlanOffer = { itemId: string; label: string };
export type HostingConfig = {
  on: boolean; authorized: boolean; tokenEnc: string; paymentMethodId: number; tlds: string[];
  marginBps: number; minMarginUsd: number; vatBps: number; plans: MailPlanOffer[];
  mailDns: string; mailSettings: string; notifyDays: number[];
};
export const HOSTING_DEFAULTS: HostingConfig = { on: false, authorized: false, tokenEnc: '', paymentMethodId: 0, tlds: ['com', 'net', 'org', 'online', 'store'],
  marginBps: 3000, minMarginUsd: 2, vatBps: 2000, plans: [], mailDns: '', mailSettings: '', notifyDays: [30, 15, 7, 3, 0] };
export const hostingRef = () => db.doc('hosting_settings/config');
export async function hostingConfig(): Promise<HostingConfig> { return { ...HOSTING_DEFAULTS, ...((await hostingRef().get()).data() ?? {}) }; }
export const hostingReady = (c: HostingConfig) => c.on && c.authorized && !!c.tokenEnc;
export const tokenOf = (c: HostingConfig) => (c.tokenEnc ? dec(c.tokenEnc) : '');
/** Prix de vente en unités (1e-6 $) à partir d'un prix catalogue en centimes hors taxe : taxe payée par nous incluse, puis marge. */
export function hostingPrice(cents: number, c: Pick<HostingConfig, 'marginBps' | 'minMarginUsd' | 'vatBps'>) {
  const cost = Math.ceil(cents * 10_000 * (1 + c.vatBps / 10_000));
  return { costUnits: cost, priceUnits: Math.ceil((cost + Math.max(Math.round(c.minMarginUsd * 1e6), (cost * c.marginBps) / 10_000)) / 10_000) * 10_000 };
}
