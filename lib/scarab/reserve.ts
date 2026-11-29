import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { notify } from '../audit';
import { info, warn } from '../log';
import { centsToUnits } from './pricing';
import { cardRef, freezeCard } from './cards';
// Réserve de sécurité des Virtuals cards pro. Les frais de refus (2ᵉ et 3ᵉ refus) et hors États-Unis sont facturés à NOTRE portefeuille puis répercutés à l'utilisateur
// (voir declinefee.ts) : sans fonds chez lui, c'est nous qui avançons. Règle : la carte n'est utilisable (affichage des détails, code de vérification, dégel)
// que si le solde Coinvera de l'utilisateur (solde disponible + crédit cartes pro) couvre au moins DEUX frais de refus et n'est pas négatif.
// Sinon : détails masqués et cartes SANS FONDS gelées automatiquement (sans perte d'argent), dégelées seules dès que la réserve est reconstituée.
// Attention (doc du prestataire) : un refus pour solde insuffisant, une autorisation abandonnée ET une tentative sur une carte gelée comptent tous comme refus facturés ; geler une carte qui a des fonds provoquerait donc des refus.
// Solde négatif : cartes gelées tout de suite, relances à J+1, J+3 et J+7. Aucune carte n'est JAMAIS fermée pour solde insuffisant : elles restent gelées jusqu'à la régularisation.
export const DECLINE_FEE_CENTS = 150;                                   // frais d'un refus facturé (1,50 $)
export const RESERVE_UNITS = centsToUnits(Math.max(1, Math.floor(Number(process.env.SCARAB_RESERVE_CENTS) || 2 * DECLINE_FEE_CENTS)));   // 3,00 $ par défaut
export const DEBT_STEPS = [1, 3, 7];                                    // jours : relances (aucune fermeture)
const DAY = 86_400_000, usd = (u: number) => (u / 1e6).toFixed(2);
export type Reserve = { ok: boolean; negative: boolean; spendable: number; needed: number; missing: number; debt: number };
export const reserveOf = (bal: Record<string, number> | undefined | null): Reserve => {
  const available = Number(bal?.available ?? 0) || 0, credit = Math.max(0, Number(bal?.scarab_credit ?? 0) || 0), spendable = available + credit, negative = available < 0;
  return { ok: !negative && spendable >= RESERVE_UNITS, negative, spendable, needed: RESERVE_UNITS, missing: Math.max(0, RESERVE_UNITS - spendable), debt: Math.max(0, -available) };
};
export const reserveState = async (uid: string) => reserveOf((await db.doc(`balances/${uid}`).get()).data() as any);
export async function assertReserve(uid: string) { if (!(await reserveState(uid)).ok) throw new HttpError(402, 'reserve_required'); }
const liveCards = async (uid: string) => (await db.collection('scarab_cards').where('merchantId', '==', uid).get()).docs.filter(d => !['terminated', 'expired', 'failed', 'pending'].includes(String(d.data().status)));
// Applique la règle à un utilisateur : à appeler après un frais, après un dépôt et par le cron. Idempotent ; chaque erreur du prestataire est isolée par carte.
export async function enforceReserve(uid: string, now = Date.now()) {
  const r = await reserveState(uid), out = { frozen: 0, unfrozen: 0, reminded: 0 }, dref = db.doc(`scarab_debts/${uid}`);
  const cards = await liveCards(uid);
  if (!r.ok && process.env.SCARAB_RESERVE_AUTOFREEZE !== 'off') {   // interrupteur d'urgence : « off » suspend UNIQUEMENT le gel automatique (les détails restent masqués)
    // Une tentative de paiement sur une carte GELÉE compte comme refus facturé (doc du prestataire) : on ne gèle donc JAMAIS une carte qui a encore des fonds (solde ≥ 1 $ ou inconnu).
    for (const d of cards) if (d.data().status === 'active' && Number.isFinite(Number(d.data().balanceMinor)) && d.data().balanceMinor !== null && Number(d.data().balanceMinor) < 100) { try { await freezeCard(uid, d.id, 'freeze'); await cardRef(d.id).set({ frozenByReserve: true }, { merge: true }); out.frozen++; } catch (e) { warn('scarab.reserve_freeze_failed', { cardId: d.id, message: (e as Error).message }); } }
    if (out.frozen) await notify(uid, 'Cartes gelées : réserve de sécurité insuffisante', `Votre solde Coinvera (${usd(r.spendable)} $) est inférieur à la réserve de sécurité de ${usd(r.needed)} $ (deux frais de refus), qui évite que les frais d’un paiement refusé ne rendent votre solde négatif. Les détails de vos cartes sont masqués et celles qui n’ont plus de fonds ont été gelées, sans perte d’argent : rechargez votre solde d’au moins ${usd(r.missing)} $ et elles seront dégelées automatiquement.`);
  } else if (r.ok) {
    for (const d of cards) if (d.data().frozenByReserve) { try { if (d.data().status === 'frozen') await freezeCard(uid, d.id, 'unfreeze'); await cardRef(d.id).set({ frozenByReserve: false }, { merge: true }); out.unfrozen++; } catch (e) { warn('scarab.reserve_unfreeze_failed', { cardId: d.id, message: (e as Error).message }); } }
    if (out.unfrozen) await notify(uid, 'Cartes dégelées', 'Votre solde couvre de nouveau la réserve de sécurité : vos cartes Virtuals cards pro sont de nouveau utilisables.');
  }
  // Recouvrement du solde négatif
  if (!r.negative) { if ((await dref.get()).exists) await dref.delete(); return out; }
  const s = await dref.get(), debt = s.exists ? s.data()! : { since: now, sent: [] as number[] };
  if (!s.exists) await dref.set({ merchantId: uid, since: now, sent: [], createdAt: now });
  const days = Math.floor((now - Number(debt.since)) / DAY), sent: number[] = [...(debt.sent ?? [])], owed = usd(r.debt);
  for (const step of DEBT_STEPS) {
    if (days < step || sent.includes(step)) continue;
    await notify(uid, step < 7 ? 'Solde Coinvera négatif : régularisez' : 'Dernier rappel : solde Coinvera négatif', `Votre solde est négatif de ${owed} $ depuis ${days} jour(s) (frais de refus de paiement). Vos cartes Virtuals cards pro restent gelées, sans perte d’argent ni fermeture : déposez de l’argent sur votre compte Coinvera pour régulariser, elles seront alors dégelées automatiquement.`); out.reminded++;
    sent.push(step);
  }
  if (sent.length !== (debt.sent ?? []).length) await dref.set({ sent, updatedAt: now }, { merge: true });
  if (out.frozen) info('scarab.reserve_enforced', { merchantId: uid, ...out });
  return out;
}
// Passe du cron : utilisateurs à solde négatif + utilisateurs ayant une carte active ou déjà gelée par la réserve (dégel automatique).
export async function sweepReserve(limit = 200) {
  const uids = new Set<string>();
  for (const d of (await db.collection('balances').where('available', '<', 0).limit(limit).get()).docs) uids.add(d.id);
  for (const d of (await db.collection('scarab_cards').where('status', '==', 'active').limit(limit).get()).docs) if (d.data().merchantId) uids.add(String(d.data().merchantId));
  for (const d of (await db.collection('scarab_cards').where('frozenByReserve', '==', true).limit(limit).get()).docs) if (d.data().merchantId) uids.add(String(d.data().merchantId));
  let n = 0; for (const uid of uids) { try { await enforceReserve(uid); n++; } catch (e) { warn('scarab.reserve_sweep_failed', { uid, message: (e as Error).message }); } }
  return n;
}

// Premier paiement refusé faute de fonds : la carte est gelée tout de suite (le 1er refus est gratuit, les suivants sont facturés). Le motif du refus, quand il est fourni, doit
// concerner les fonds ; s'il est absent on gèle par précaution. Pas de dégel automatique : l'utilisateur recharge la carte puis la dégèle lui-même (voir l'action « unfreeze »).
export const FUNDS_REASON = /fund|balance|insufficient|limit|solde/i;
export async function freezeAfterDecline(uid: string, cardId: string, reason?: string | null): Promise<boolean> {
  if (reason && !FUNDS_REASON.test(String(reason))) return false;
  const c = (await cardRef(cardId).get()).data(); if (!c || c.merchantId !== uid || c.status !== 'active') return false;
  await freezeCard(uid, cardId, 'freeze'); await cardRef(cardId).set({ frozenByDecline: true, frozenByDeclineAt: Date.now() }, { merge: true }); info('scarab.frozen_after_decline', { cardId, merchantId: uid }); return true;
}
