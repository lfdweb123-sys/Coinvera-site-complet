// Réglages VPN et IP fixes. Les clés sont saisies dans l'administration et stockées CHIFFRÉES.
import { db } from '../firebase-admin';
import { dec } from '../apikey';
export type SubsConfig = {
  vpnOn: boolean; vpnKeyEnc: string; vpnGroupId: string; vpnMonthlyUsd: number; vpnAppUrl: string; vpnGuide: string; vpnFeatures: string;
  ipOn: boolean; ipTokenEnc: string;
  marginBps: number; minMarginUsd: number;
};
export const SUBS_DEFAULTS: SubsConfig = { vpnOn: false, vpnKeyEnc: '', vpnGroupId: '', vpnMonthlyUsd: 0, vpnAppUrl: '', vpnGuide: '', vpnFeatures: '', ipOn: false, ipTokenEnc: '', marginBps: 2000, minMarginUsd: 0.5 };
export const subsRef = () => db.doc('subs_settings/config');
export async function subsConfig(): Promise<SubsConfig> { return { ...SUBS_DEFAULTS, ...((await subsRef().get()).data() ?? {}) }; }
/** Le VPN n'est vendu que si le client peut réellement s'en servir : clé, groupe, coût du contrat et lien de l'application. */
export const vpnReady = (c: SubsConfig) => c.vpnOn && !!c.vpnKeyEnc && !!c.vpnGroupId && c.vpnMonthlyUsd > 0 && !!c.vpnAppUrl;
export const ipReady = (c: SubsConfig) => c.ipOn && !!c.ipTokenEnc;
export const secretOf = (v: string) => (v ? dec(v) : '');
