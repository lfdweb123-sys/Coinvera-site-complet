import { db } from '../firebase-admin';
import { enc, dec } from '../apikey';
import { ci } from './cryptoinfra';
import { sendCardCode } from '../card-code';

// Virtuals cards standard : l'émetteur ne laisse lire le code qu'UNE fois. On le lit dès son signal pour l'envoyer au titulaire,
// et on le garde chiffré jusqu'à son échéance pour que le bouton « Code de vérification » de la carte l'affiche aussi.
export async function relayCiCode(uid: string, ext: string, cardId: number) {
  let d: any; try { d = (await ci('GET', `/v1/cards/${cardId}/otp`, { query: { user_id: ext } })).data; } catch (e: any) { if (e?.status === 404) return false; throw e; }
  if (!d?.code) return false;
  const expiresAt = Date.now() + Math.min(Math.max(Number(d.expires_in_seconds) || 300, 30), 600) * 1000;
  const view = { code: String(d.code), kind: d.kind ?? null, merchantName: d.merchant_name ?? null, amount: d.amount ?? null, currency: d.currency ?? null };
  await db.doc(`card_codes/${cardId}`).set({ merchantId: uid, enc: enc(JSON.stringify(view)), expiresAt });
  const card = (await db.doc(`card_items/${cardId}`).get()).data();
  await sendCardCode(uid, { cardId: String(cardId), code: view.code, last4: card?.last4 ?? null, merchant: view.merchantName, amount: view.amount != null ? String(view.amount) : null, currency: view.currency, expiresAt });
  return true;
}
/** Lecture unique du code gardé (null s'il n'y en a pas, ou plus). */
export async function takeCiCode(uid: string, cardId: number) {
  const ref = db.doc(`card_codes/${cardId}`); let out: any = null;
  await db.runTransaction(async tx => {
    const o = (await tx.get(ref)).data(); if (!o || o.merchantId !== uid) return;
    tx.delete(ref); if (o.expiresAt < Date.now()) return;
    out = { ...JSON.parse(dec(o.enc)), expiresIn: Math.max(0, Math.round((o.expiresAt - Date.now()) / 1000)) };
  });
  return out;
}
