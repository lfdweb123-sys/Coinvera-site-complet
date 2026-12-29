// Réglages des services SMS et WhatsApp. Les identifiants des fournisseurs sont saisis dans l'administration et stockés CHIFFRÉS ; ils ne sortent jamais du serveur.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { dec } from '../apikey';
export type CommsConfig = {
  twilioOn: boolean; twilioSid: string; twilioTokenEnc: string; defaultSender: string;
  clicksendOn: boolean; clicksendUser: string; clicksendKeyEnc: string; clicksendAuthorized: boolean;
  marginBps: number; minMarginUsd: number; numberMarginBps: number; waSessionUsd: number; waTemplateUsd: number; graceDays: number; hookKey: string; complianceEmail: string;
  mmsUsd: number; waAppId: string; waConfigId: string; waSolutionId: string; messagingServiceSid: string;
  /** Règles par pays de destination : marge propre, fournisseur imposé ou envoi fermé. */
  countryRules: Record<string, { marginBps?: number; provider?: 'twilio' | 'clicksend' | ''; off?: boolean }>;
};
export const COMMS_DEFAULTS: CommsConfig = { twilioOn: false, twilioSid: '', twilioTokenEnc: '', defaultSender: '', clicksendOn: false, clicksendUser: '', clicksendKeyEnc: '', clicksendAuthorized: false,
  marginBps: 3000, minMarginUsd: 0.01, numberMarginBps: 3000, waSessionUsd: 0, waTemplateUsd: 0, graceDays: 7, hookKey: '', complianceEmail: '',
  mmsUsd: 0, waAppId: '', waConfigId: '', waSolutionId: '', messagingServiceSid: '', countryRules: {} };
export const commsRef = () => db.doc('comms_settings/config');
export async function commsConfig(): Promise<CommsConfig> { return { ...COMMS_DEFAULTS, ...((await commsRef().get()).data() ?? {}) }; }
export async function hookKey() { const c = await commsConfig(); if (c.hookKey) return c.hookKey; const k = crypto.randomBytes(24).toString('hex'); await commsRef().set({ hookKey: k }, { merge: true }); return k; }
export const twilioReady = (c: CommsConfig) => c.twilioOn && !!c.twilioSid && !!c.twilioTokenEnc;
/** ClickSend interdit la revente sans statut revendeur (conditions générales, art. 11.1) : activation refusée tant que l'autorisation n'est pas confirmée. */
export const clicksendReady = (c: CommsConfig) => c.clicksendOn && c.clicksendAuthorized && !!c.clicksendUser && !!c.clicksendKeyEnc;
export const secretOf = (v: string) => (v ? dec(v) : '');
