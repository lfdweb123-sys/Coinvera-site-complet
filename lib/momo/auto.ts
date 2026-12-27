import { db } from '../firebase-admin';
import { toUnits } from '../money';
import { warn } from '../log';
import { momoSettings, requestMomo } from './withdraw';
// Retrait automatique vers mobile money quand le solde atteint le seuil choisi. Exclusif du retrait automatique crypto (un seul des deux est actif).
export const AUTO_THRESHOLDS = [50, 100, 250, 500, 1000];
const OPEN = ['queued', 'pending_admin', 'sending', 'processing', 'needs_review'];
export async function runMomoAuto(now = Date.now()) {
  const s = await momoSettings(); if (!s.enabled) return 0; let n = 0;
  for (const d of (await db.collection('merchant_settings').where('momoAuto', '==', true).limit(200).get()).docs) {
    try {
      const c = d.data(); if (now - (c.momoUpdatedAt ?? 0) < 24 * 3600_000) continue;   // réglage modifié il y a moins de 24 h : rien
      const m = (await db.doc(`merchants/${d.id}`).get()).data(); if (m?.status !== 'active' || !m.twoFactor) continue;
      const available = ((await db.doc(`balances/${d.id}`).get()).data()?.available ?? 0) as number;
      if (available < toUnits(c.momoThreshold ?? 50)) continue;
      const open = (await db.collection('momo_withdrawals').where('merchantId', '==', d.id).where('status', 'in', OPEN).limit(1).get()).docs.length; if (open) continue;   // un seul retrait à la fois
      const amountUnits = Math.min(Math.floor(available / 10_000) * 10_000, toUnits(s.maxUsd));
      await requestMomo({ uid: d.id }, { methodId: c.momoMethodId, phone: c.momoPhone, amountUnits, requestId: `auto-${Math.floor(now / 3600_000)}`, minLocal: 1, auto: true });
      n++;
    } catch (e) { warn('cron.momo_auto_skipped', { merchantId: d.id, reason: (e as Error).message }); }
  }
  return n;
}
