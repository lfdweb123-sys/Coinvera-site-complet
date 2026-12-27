import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { enc, dec } from '../apikey';
import { notify, notifyQuiet } from '../audit';
import { alertAdmins } from '../admin-alert';
import { sendCardCode, purgeCardCodes } from '../card-code';
import { chargeCardFee } from './declinefee';
import { enforceReserve, freezeAfterDecline } from './reserve';
import { warn } from '../log';
import { onKycEvent } from './customers';
import { cardRef, creditTermination, refreshCard } from './cards';
import { onWithdrawn, onWithdrawalFailed } from './withdraw';
import { finalize, openOrdersForCard, reconcileOpenIssues } from './orders';
import { reconcileTransfer } from './transfers';

// Signature : en-tête `t=<secondes>, v1=<hex>` ; v1 = HMAC-SHA256 hexadécimal de « <t>.<corps BRUT> », clé = secret de l'endpoint (texte, tel quel).
// La tolérance sur l'horodatage protège contre le rejeu d'une livraison interceptée.
export function parseSignature(h: string) { const t = /(?:^|[,\s])t=(\d+)/.exec(h)?.[1], v = /(?:^|[,\s])v1=([0-9a-f]+)/i.exec(h)?.[1]; return t && v ? { t: Number(t), v1: v.toLowerCase() } : null; }
export function verifyWebhook(raw: string, header: string, secret: string, nowMs = Date.now(), toleranceSec = 900) {
  const p = parseSignature(header); if (!p || Math.abs(nowMs / 1000 - p.t) > toleranceSec) return false;
  const a = Buffer.from(crypto.createHmac('sha256', secret).update(`${p.t}.${raw}`).digest('hex'), 'utf8'), b = Buffer.from(p.v1, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const uidOfCard = async (cardId: string) => ((await cardRef(cardId).get()).data()?.merchantId as string | undefined) ?? null;

// Code à usage unique (3-D Secure, Apple Pay / Google Pay) : seul le titulaire doit le voir, et tout de suite. Livré UNE fois par ScarabPay, jamais rejoué.
// Pour qu'il atteigne le titulaire sans qu'il reste ici : chiffré, valable quelques minutes au plus (échéance du prestataire), effacé à la première lecture,
// jamais journalisé ni affiché au support. Le titulaire le reçoit aussi par e-mail et en notification (lib/card-code.ts).
async function relayCode(uid: string, cardId: string, d: any) {
  const expiresAt = d.expires_at ? Math.min(Date.parse(d.expires_at) || Infinity, Date.now() + 10 * 60_000) : Date.now() + 5 * 60_000;
  await db.doc(`scarab_codes/${cardId}`).set({ merchantId: uid, enc: enc(String(d.activation_code)), purpose: d.purpose === 'wallet' ? 'wallet' : 'purchase', merchant: d.merchant_name ?? null, amount: d.amount_minor != null ? (Number(d.amount_minor) / 100).toFixed(2) : null, currency: d.currency ?? null, expiresAt });
  await cardRef(cardId).set({ codeWaiting: true, updatedAt: Date.now() }, { merge: true });
  await sendCardCode(uid, { cardId, code: String(d.activation_code), last4: d.last4 ?? (await cardRef(cardId).get()).data()?.last4 ?? null, merchant: d.merchant_name ?? null, amount: d.amount_minor != null ? (Number(d.amount_minor) / 100).toFixed(2) : null, currency: d.currency ?? null, expiresAt });
}
// Lecture unique : le document est supprimé dans la même transaction que la lecture.
export async function takeCode(uid: string, cardId: string) {
  const ref = db.doc(`scarab_codes/${cardId}`); let out: any = null;
  await db.runTransaction(async tx => {
    const o = (await tx.get(ref)).data(); if (!o || o.merchantId !== uid) return;
    tx.delete(ref); if (o.expiresAt < Date.now()) return;
    out = { code: dec(o.enc), purpose: o.purpose, merchant: o.merchant, amount: o.amount, currency: o.currency, expiresInSeconds: Math.max(0, Math.round((o.expiresAt - Date.now()) / 1000)) };
  });
  await cardRef(cardId).set({ codeWaiting: false }, { merge: true }); return out;
}
export async function purgeExpiredCodes() {
  await purgeCardCodes().catch(e => warn('card_code.purge_failed', { message: (e as Error).message }));
  const q = await db.collection('scarab_codes').where('expiresAt', '<', Date.now()).limit(200).get(); const b = db.batch(); q.docs.forEach(d => b.delete(d.ref)); await b.commit(); return q.size;
}

// Alerte à chaque paiement réussi ou remboursement. Un paiement arrive souvent deux fois (autorisation puis encaissement) : une seule alerte.
export async function notifyPurchase(uid: string, cardId: string, d: any) {
  const kind = String(d?.type ?? ''), status = String(d?.status ?? ''), minor = Math.abs(Number(d?.amount_minor ?? 0));
  if (!['authorization', 'capture', 'refund'].includes(kind) || /declin|fail|revers|cancel/i.test(status) || !(minor > 0) || !d.transaction_id) return false;
  const card = (await cardRef(cardId).get()).data(); if (kind === 'refund' && ['terminated', 'expired'].includes(card?.status)) return false;   // solde de fermeture : déjà annoncé
  const merchant = String(d.merchant_name ?? '').slice(0, 60), h = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 32);
  try { await db.doc(`scarab_txn_seen/${h(`${cardId}|${d.transaction_id}`)}`).create({ at: Date.now() }); } catch { return false; }   // déjà traité (changement de statut)
  if (kind !== 'refund') {
    const pair = db.doc(`scarab_txn_seen/${h(`${cardId}|${minor}|${merchant}`)}`), seen = (await pair.get()).data();
    if (seen && seen.kind !== kind && Date.now() - seen.at < 7 * 86_400_000) { await pair.delete(); return false; }
    await pair.set({ kind, at: Date.now() });
  }
  const amount = `${(minor / 100).toFixed(2)} ${d.currency ?? 'USD'}`, title = kind === 'refund' ? 'Remboursement sur votre carte' : 'Paiement par carte';
  await notifyQuiet(uid, title, `${amount}${merchant ? ` · ${merchant}` : ''}${card?.last4 ? ` · carte •••• ${card.last4}` : ''}`, undefined, '/dashboard/mes-cartes');
  return true;
}

// Les webhooks sont des SIGNAUX : chaque événement déclenche une relecture à la source, jamais une écriture directe depuis la charge utile
// (seules exceptions : le montant remboursé d'une fermeture et les frais exacts d'une recharge, qui n'existent nulle part ailleurs).
export async function handleEvent(type: string, d: any) {
  if (type.startsWith('customer.kyc.')) { if (d?.customer_id) await onKycEvent(String(d.customer_id), type, d.reason); return 'ok'; }
  if (type.startsWith('withdrawal.')) return 'ignored';   // retraits du portefeuille : gérés dans le portail ScarabPay
  if (type === 'deposit.credited') { await alertAdmins('Portefeuille ScarabPay crédité', ['Un dépôt vient d’être ajouté au portefeuille du programme.'], [['Montant crédité', `${(Number(d?.credited_amount_minor ?? 0) / 100).toFixed(2)} $`], ['Dépôt', String(d?.deposit_id ?? '')]]); return 'ok'; }
  // Transferts internationaux : simple signal, l'état est relu à la source.
  if (type.startsWith('payout.')) { const ref = String(d?.client_reference ?? ''); if (ref) await reconcileTransfer(ref); return 'ok'; }
  const cid = d?.card_id ? String(d.card_id) : ''; if (!cid) return 'ignored';
  const uid = await uidOfCard(cid);
  if (!uid) { warn('scarab.webhook_unknown_card', { type }); return 'unknown_card'; }
  switch (type) {
    case 'card.issued': case 'card.issue_failed': {
      await refreshCard(uid, cid).catch(() => {});
      const mine = await openOrdersForCard(cid, 'issue');
      if (mine.length) { for (const o of mine) { if (type === 'card.issued') await finalize(o.id, true, {}); else await finalize(o.id, false, { error: 'provider_rejected' }); } }
      else await reconcileOpenIssues();   // 202 sans identifiant de carte : on rejoue la clé des créations en attente pour apprendre laquelle vient d'aboutir
      break;
    }
    case 'card.recharged': case 'card.recharge_failed': {
      const amt = Number(d.amount_minor); const o = (await openOrdersForCard(cid, 'topup')).find(x => x.data().amountMinor === amt);
      if (o) { if (type === 'card.recharged') await finalize(o.id, true, { feeMinor: Number.isFinite(Number(d.fee_minor)) ? Number(d.fee_minor) : undefined }); else await finalize(o.id, false, { error: 'provider_rejected' }); }
      await refreshCard(uid, cid).catch(() => {}); break;
    }
    case 'card.frozen': case 'card.unfrozen': case 'card.expired': await refreshCard(uid, cid).catch(() => {}); break;
    case 'card.withdrawn': await onWithdrawn(cid, d); break;
    case 'card.withdrawal_failed': await onWithdrawalFailed(cid, d); break;
    case 'card.terminated': await creditTermination(cid, Number(d.refunded_amount_minor ?? 0)); break;
    case 'card.termination_refunded': await creditTermination(cid, Number(d.net_amount_minor ?? 0)); await refreshCard(uid, cid).catch(() => {}); break;
    case 'card.activation_code': if (d.activation_code) { await relayCode(uid, cid, d); } break;
    case 'card.transaction.declined': {
      await refreshCard(uid, cid).catch(() => {});
      // Dès le 2ᵉ refus, le message « frais débités » (card.fee_charged) prend le relais : on n'envoie ici que l'explication de la règle.
      const n = Number((await cardRef(cid).get()).data()?.declineCount ?? 0);
      const frozen = await freezeAfterDecline(uid, cid, d.decline_reason ?? d.reason ?? null).catch(e => { warn('scarab.freeze_after_decline_failed', { cardId: cid, message: (e as Error).message }); return false; });
      if (frozen) await notify(uid, 'Carte gelée après un paiement refusé', 'Un paiement a été refusé sur votre Virtuals cards pro, faute de fonds : par précaution, la carte a été gelée automatiquement (sans perte d’argent). Le premier refus est gratuit, les suivants sont facturés et le 3ᵉ ferme définitivement la carte. Dégelez-la depuis Mes cartes puis rechargez-la avant tout nouveau paiement : une tentative sur une carte gelée compte aussi comme un refus.');
      else if (n < 2) await notify(uid, 'Paiement refusé', 'Un paiement a été refusé sur votre Virtuals cards pro. Le premier refus d’une carte est gratuit ; les suivants entraînent des frais débités de votre solde, et au 3ᵉ refus la carte est fermée. Gardez-la approvisionnée.');
      break;
    }
    case 'card.fee_charged': {
      // Facturé à NOTRE portefeuille par le réseau carte : suivi dans l'admin, et répercuté à l'utilisateur pour les refus de paiement et les paiements hors États-Unis (voir declinefee.ts).
      const amountMinor = Number(d.amount_minor ?? 0), violation = d.violation_count != null ? Number(d.violation_count) : null;
      const r = await chargeCardFee({ uid, cardId: cid, kind: String(d.kind ?? ''), amountMinor, violation, txId: d.transaction_id ? String(d.transaction_id) : null });
      await db.doc(`scarab_fees/${cid}_${d.transaction_id ?? violation ?? d.kind ?? 'x'}_${amountMinor}`).set({ merchantId: uid, cardId: cid, kind: d.kind ?? null, amountMinor, violationCount: violation, cardTerminated: !!d.card_terminated, passedOn: r.charged || undefined, chargedUnits: r.units || undefined, at: Date.now() }, { merge: true });
      if (r.charged) await enforceReserve(uid).catch(e => warn('scarab.reserve_after_fee_failed', { cardId: cid, message: (e as Error).message }));   // réserve entamée : gel immédiat des cartes
      break;
    }
    case 'card.transaction': await cardRef(cid).set({ balanceMinor: Number.isFinite(Number(d.card_balance_minor)) ? Number(d.card_balance_minor) : null, updatedAt: Date.now() }, { merge: true }); await notifyPurchase(uid, cid, d).catch(e => warn('scarab.purchase_notify_failed', { cardId: cid, message: (e as Error).message })); break;
  }
  return 'ok';
}
