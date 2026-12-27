import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { postEntry, readBal, writeBal } from '../ledger';
import { notify, merchantLabel } from '../audit';
import { alertAdmins } from '../admin-alert';
import { info, warn } from '../log';
import { sp } from '../scarab/client';
import { centsToUnits, centsToUsd } from '../scarab/pricing';
// Virements reçus sur les comptes bancaires des utilisateurs : détectés par la tâche planifiée, puis ajoutés au solde Coinvera moins la commission.
// Par défaut l'administrateur confirme chaque crédit (l'argent doit d'abord être vu dans le portefeuille) ; le crédit automatique s'active dans Admin.
export const BANK_DEFAULTS = { auto: false, autoSince: 0, flat: 0, bps: 300 };
export type BankSettings = typeof BANK_DEFAULTS;
export const BANK_FLOOR_BPS = 150;   // jamais moins : environ 0,5 % de conversion + 1 % de bénéfice
export async function bankSettings(): Promise<BankSettings> {
  try { return { ...BANK_DEFAULTS, ...((await db.doc('bank_settings/config').get()).data() ?? {}) }; } catch { return { ...BANK_DEFAULTS }; }
}
export function bankCommission(grossMinor: number, s: Pick<BankSettings, 'flat' | 'bps'>) {
  const c = Math.max(Math.round(Number(s.flat) * 100) + Math.ceil(grossMinor * Number(s.bps) / 10_000 - 1e-9), Math.ceil(grossMinor * BANK_FLOOR_BPS / 10_000 - 1e-9));
  return Math.min(c, grossMinor);
}

// Enregistre un virement vu chez le prestataire (une seule fois), prévient l'utilisateur et l'administrateur.
export async function recordDeposit(uid: string, accountId: string, x: any) {
  const id = String(x?.id ?? ''); if (!/^[0-9A-Za-z_-]{4,64}$/.test(id) || String(x.status ?? '') !== 'received') return false;
  const amountMinor = Math.round(Number(x.amount_minor ?? 0)), providerFeeMinor = Math.max(0, Math.round(Number(x.fee_minor ?? 0)));
  const grossMinor = amountMinor - providerFeeMinor; if (!(grossMinor > 0)) return false;   // les frais du prestataire sont toujours déduits d'abord
  const occurredAtMs = Date.parse(String(x.occurred_at ?? '').replace(' ', 'T') + 'Z') || Date.now();
  try { await db.doc(`bank_deposits/${id}`).create({ merchantId: uid, accountId, amountMinor, providerFeeMinor, grossMinor, sourceAmountMinor: Number(x.source_amount_minor ?? 0), sourceCurrency: String(x.source_currency ?? ''), status: 'pending', occurredAtMs, createdAtMs: Date.now() }); }
  catch { return false; }
  const s = await bankSettings(), amount = `${centsToUsd(grossMinor)} $`;
  if (s.auto && occurredAtMs >= s.autoSince) { await creditDeposit(id); return true; }
  await notify(uid, 'Virement reçu', `Un virement de ${amount} est arrivé sur votre compte bancaire. Il sera ajouté à votre solde après vérification.`, '/dashboard/comptes-bancaires').catch(() => {});
  await alertAdmins('Virement bancaire à créditer', ['Vérifiez que l’argent est bien arrivé dans votre portefeuille ScarabPay, puis créditez-le dans Admin > Virements et contrôle.'], [['Utilisateur', await merchantLabel(uid).catch(() => uid)], ['Montant', amount], ['Virement', id]]).catch(() => {});
  return true;
}
export async function creditDeposit(id: string) {
  const ref = db.doc(`bank_deposits/${id}`), s = await bankSettings(); let uid = '', net = 0, fee = 0;
  await db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data(); if (!d || d.status !== 'pending') throw new HttpError(409, 'scarab_wrong_state');
    const bal = await readBal(tx, d.merchantId); uid = d.merchantId; fee = bankCommission(d.grossMinor, s); net = d.grossMinor - fee;
    const gross = centsToUnits(d.grossMinor), units = centsToUnits(net), com = centsToUnits(fee);
    postEntry(tx, `bank_deposit_${id}`, uid, 'bank_deposit', [{ account: 'central:funds', dir: 'debit', amount: gross }, ...(units ? [{ account: `merchant:${uid}:available`, dir: 'credit' as const, amount: units }] : []), ...(com ? [{ account: 'platform:revenue', dir: 'credit' as const, amount: com }] : [])], { depositId: id });
    writeBal(tx, uid, { ...bal, available: bal.available + units, totalReceived: (bal.totalReceived ?? 0) + gross, feesPaid: (bal.feesPaid ?? 0) + com });
    tx.update(ref, { status: 'credited', feeMinor: fee, netMinor: net, creditedAtMs: Date.now() });
  });
  info('bank.deposit_credited', { depositId: id, merchantId: uid, net, fee });
  await notify(uid, 'Virement ajouté à votre solde', `${centsToUsd(net)} $ ajoutés à votre solde (commission : ${centsToUsd(fee)} $).`, '/dashboard/comptes-bancaires').catch(() => {});
}
export async function ignoreDeposit(id: string) {
  const ref = db.doc(`bank_deposits/${id}`);
  await db.runTransaction(async tx => { const d = (await tx.get(ref)).data(); if (!d || d.status !== 'pending') throw new HttpError(409, 'scarab_wrong_state'); tx.update(ref, { status: 'ignored' }); });
}
// Appelé par la tâche planifiée : les comptes actifs les moins récemment relus d'abord, 30 par passage.
export async function pollBankDeposits(limit = 30) {
  const accounts = (await db.collection('bank_accounts').where('status', '==', 'active').get()).docs.sort((a, b) => (a.data().polledAt ?? 0) - (b.data().polledAt ?? 0)).slice(0, limit); let found = 0;
  for (const a of accounts) {
    try { const list = ((await sp('GET', `/bank-accounts/${a.id}/deposits`)).data as any[]) ?? [];
      for (const x of list) if (await recordDeposit(a.data().merchantId, a.id, x)) found++;
    } catch (e) { warn('bank.deposits_poll_failed', { accountId: a.id, message: (e as Error).message }); }
    await db.doc(`bank_accounts/${a.id}`).update({ polledAt: Date.now() }).catch(() => {});
  }
  return found;
}
export async function creditStates(uid: string) {
  return new Map((await db.collection('bank_deposits').where('merchantId', '==', uid).get()).docs.map(d => [d.id, d.data()]));
}
