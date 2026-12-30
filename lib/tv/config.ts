// Réglages des services TV et cartes cadeaux. Les clés des fournisseurs sont saisies dans l'administration et stockées CHIFFRÉES ; elles ne sortent jamais du serveur.
import { db } from '../firebase-admin';
import { dec } from '../apikey';
export type TvConfig = {
  reloadlyOn: boolean; reloadlyId: string; reloadlySecretEnc: string;
  budpayOn: boolean; budpaySecretEnc: string; budpayPublic: string;
  marginBps: number; minMarginUsd: number;
  /** Fermetures : `source:id:PAYS` (opérateur ou produit) ou `*:*:PAYS` (tout un pays). */
  off: string[];
};
export const TV_DEFAULTS: TvConfig = { reloadlyOn: false, reloadlyId: '', reloadlySecretEnc: '', budpayOn: false, budpaySecretEnc: '', budpayPublic: '', marginBps: 500, minMarginUsd: 0.2, off: [] };
export const tvRef = () => db.doc('tv_settings/config');
export async function tvConfig(): Promise<TvConfig> { return { ...TV_DEFAULTS, ...((await tvRef().get()).data() ?? {}) }; }
export const reloadlyReady = (c: TvConfig) => c.reloadlyOn && !!c.reloadlyId && !!c.reloadlySecretEnc;
export const budpayReady = (c: TvConfig) => c.budpayOn && !!c.budpaySecretEnc && !!c.budpayPublic;
export const secretOf = (v: string) => (v ? dec(v) : '');
export const offKey = (source: string, id: string | number, country: string) => `${source}:${id}:${country}`;
export const isOff = (c: TvConfig, source: string, id: string | number, country: string) => c.off.includes(offKey(source, id, country)) || c.off.includes(`*:*:${country}`);
