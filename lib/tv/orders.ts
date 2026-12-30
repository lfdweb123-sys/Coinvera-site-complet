// Commande payée avec le portefeuille : réservation, appel au fournisseur, puis débit définitif (succès) ou retour des fonds (refus certain).
// Issue incertaine : les fonds restent réservés, on relit chez le fournisseur ; jamais de remboursement automatique à l'aveugle.
// Les codes des cartes sont chiffrés, jamais journalisés, et visibles seulement par l'acheteur.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { holds } from '../comms/money';
import { enc, dec } from '../apikey';
import { notify } from '../audit';
import { alertAdmins } from '../admin-alert';
import { warn } from '../log';
import { tvConfig, type TvConfig } from './config';
import { budpay, giftcards, utilities, ProviderError } from './providers';
import { price, PROVIDER_OF, type Selection, type Source } from './catalog';

export const wallet = holds('tv', 'tv');
export const orderRef = (id: string) => db.doc(`tv_orders/${id}`);
export type Status = 'pending' | 'processing' | 'awaiting_delivery' | 'successful' | 'failed' | 'refunded';
export const OPEN: Status[] = ['pending', 'processing', 'awaiting_delivery'];
export const mask = (s: string) => (s.length <= 4 ? '••••' : '•••• ' + s.slice(-4));
export const cleanSubscriber = (s: string) => s.replace(/[\s.-]/g, '');
export const SUBSCRIBER = /^[A-Za-z0-9]{5,20}$/;
const usd = (u: number) => (u / 1e6).toFixed(2) + ' $';

export type Buyer = { uid: string; email: string };
export type Buy = Selection & { requestId: string; maxUnits: number; subscriber?: string; countryConfirmed?: boolean };

export async function buy(u: Buyer, b: Buy) {
  const id = `${u.uid}_${b.requestId}`, ref = orderRef(id);
  const known = (await ref.get()).data(); if (known) return view(id, known);   // même demande = même commande
  const c = await tvConfig(), q = await price(c, b);
  if (q.priceUnits > b.maxUnits) throw new HttpError(409, 'price_changed', { priceUnits: q.priceUnits });
  if (q.netflix && !b.countryConfirmed) throw new HttpError(400, 'tv_country_confirm');
  let subscriber = '', customerName = '';
  if (q.source !== 'g') {
    subscriber = cleanSubscriber(b.subscriber ?? ''); if (!SUBSCRIBER.test(subscriber)) throw new HttpError(400, 'tv_subscriber_invalid');
    if (q.source === 'b') customerName = await validate(c, q.id, subscriber);   // le numéro est revérifié juste avant le débit
  }
  const data = { kind: q.source === 'g' ? 'gift' : 'tv', source: q.source, provider: PROVIDER_OF[q.source], offerId: q.id, title: q.title, bouquet: q.bouquet, country: q.country,
    subscriberMasked: subscriber ? mask(subscriber) : '', subscriberEnc: subscriber ? enc(subscriber) : '', customerName,
    localAmount: q.localAmount, localCurrency: q.localCurrency, fxRate: q.fxRate, baseUnits: q.baseUnits, providerFeeUnits: q.providerFeeUnits, costUnits: q.costUnits, feeUnits: q.feeUnits, priceUnits: q.priceUnits,
    status: 'pending' as Status, providerRef: '', codesEnc: '', hasCode: false, error: '' };
  if (!(await wallet.reserve(u.uid, id, q.priceUnits, ref, data))) return view(id, (await ref.get()).data()!);
  try {
    if (q.source === 'g') {
      const r: any = await giftcards(c).order({ productId: Number(q.id), quantity: 1, unitPrice: q.localAmount, senderName: 'Coinvera', customIdentifier: id, recipientEmail: u.email });
      await apply(id, giftState(r), String(r?.transactionId ?? ''), c);
    } else if (q.source === 'r') {
      const r: any = await utilities(c).pay({ billerId: Number(q.id), subscriberAccountNumber: subscriber, amount: q.localAmount, useLocalAmount: q.useLocal, referenceId: id });
      await apply(id, billState(r?.status), String(r?.id ?? ''), c);
    } else {
      const r: any = await budpay(c).pay({ provider: q.id, number: subscriber, code: q.code, reference: id });
      await apply(id, budState(r?.status), String(r?.orderNo ?? ''), c);
    }
  } catch (e) {
    if (e instanceof ProviderError) {
      await fail(id, e.code);
      void alertAdmins('TV et cartes cadeaux : commande refusée par le fournisseur', ['La commande a été refusée et le client n’a pas été débité. Vérifiez le solde et les accès du compte fournisseur.'], [['Commande', id], ['Fournisseur', data.provider], ['Motif', e.code], ['Code HTTP', String(e.status)]]);
    } else {
      warn('tv.order_unknown', { id });   // les fonds restent réservés : la relecture tranchera
      await ref.set({ updatedAtMs: Date.now() }, { merge: true });
    }
  }
  return view(id, (await ref.get()).data()!);
}

export async function validate(c: TvConfig, operator: string, subscriber: string) {
  try { return await budpay(c).validate(operator, subscriber); }
  catch (e) { throw e instanceof ProviderError ? new HttpError(400, 'tv_subscriber_invalid') : new HttpError(502, 'tv_unavailable'); }
}

type State = 'successful' | 'failed' | 'processing' | 'pending';
const giftState = (r: any): State => ({ SUCCESSFUL: 'successful', FAILED: 'failed', REFUNDED: 'failed', PROCESSING: 'processing', PENDING: 'processing' } as Record<string, State>)[String(r?.status)] ?? 'pending';
const billState = (s: unknown): State => ({ SUCCESSFUL: 'successful', FAILED: 'failed', REFUNDED: 'failed', PROCESSING: 'processing', PENDING: 'processing' } as Record<string, State>)[String(s)] ?? 'pending';
const budState = (s: unknown): State => ({ delivered: 'successful', failed: 'failed', pending: 'processing' } as Record<string, State>)[String(s).toLowerCase()] ?? 'pending';

async function fail(id: string, reason: string) {
  const ref = orderRef(id);
  if (await wallet.finish(id, ref, false, { status: 'failed', error: reason, updatedAtMs: Date.now() })) await tell(id, 'Commande échouée', 'n’a pas abouti. Le montant réservé est revenu sur votre solde.');
}
async function tell(id: string, title: string, text: string) {
  const o = (await orderRef(id).get()).data(); if (!o) return;
  await notify(o.merchantId, title, `Votre commande ${o.title} (${usd(o.priceUnits)}) ${text}`).catch(e => warn('tv.notify_failed', { id, message: (e as Error).message }));
}

/** Applique l'état annoncé par le fournisseur. Rejouable sans effet double. */
export async function apply(id: string, state: State, providerRef: string, c: TvConfig) {
  const ref = orderRef(id);
  if (providerRef) await ref.set({ providerRef, updatedAtMs: Date.now() }, { merge: true });
  if (state === 'failed') return fail(id, 'provider_failed');
  if (state !== 'successful') { const o = (await ref.get()).data(); if (o && OPEN.includes(o.status) && o.status !== 'awaiting_delivery') await ref.set({ status: state, updatedAtMs: Date.now() }, { merge: true }); return; }
  const o0 = (await ref.get()).data()!; const gift = o0.source === 'g';
  const first = await wallet.finish(id, ref, true, { status: gift ? 'awaiting_delivery' : 'successful', updatedAtMs: Date.now() });
  if (gift) await deliver(id, c);
  else if (first) await tell(id, 'Abonnement réglé', 'est réussie.');
}

/** Récupère les codes d'une carte payée. Tant qu'ils manquent, la commande reste « livraison en attente ». */
export async function deliver(id: string, c: TvConfig) {
  const ref = orderRef(id), o = (await ref.get()).data(); if (!o || o.money !== 'charged' || o.hasCode || !o.providerRef) return;
  let cards: any[] = [];
  try { cards = await giftcards(c).cards(o.providerRef); } catch { warn('tv.cards_unavailable', { id }); return; }
  const codes = cards.map(x => ({ number: String(x?.cardNumber ?? ''), pin: String(x?.pinCode ?? '') })).filter(x => x.number || x.pin);
  if (!codes.length) return;
  await ref.set({ codesEnc: enc(JSON.stringify(codes)), hasCode: true, status: 'successful', updatedAtMs: Date.now() }, { merge: true });
  await tell(id, 'Carte cadeau disponible', 'est prête. Ouvrez « Mes commandes » pour voir le code.');   // jamais le code dans un e-mail ou une notification
}

/** Code visible uniquement par l'acheteur. */
export async function codes(uid: string, id: string) {
  let o = (await orderRef(id).get()).data(); if (!o || o.merchantId !== uid) throw new HttpError(404, 'not_found');
  if (!o.hasCode) { await deliver(id, await tvConfig()); o = (await orderRef(id).get()).data()!; }
  if (!o.hasCode || o.status === 'refunded') throw new HttpError(409, 'tv_code_unavailable');
  return JSON.parse(dec(o.codesEnc)) as { number: string; pin: string }[];
}

/** Relit une commande ouverte chez le fournisseur. */
export async function settle(id: string, c: TvConfig) {
  const o = (await orderRef(id).get()).data(); if (!o || !OPEN.includes(o.status)) return;
  if (o.status === 'awaiting_delivery') return deliver(id, c);
  try {
    if (o.source === 'g') {
      const r: any = o.providerRef ? await giftcards(c).transaction(o.providerRef) : await giftcards(c).find(id);
      if (r) await apply(id, giftState(r), String(r.transactionId ?? o.providerRef ?? ''), c);
    } else if (o.source === 'r') {
      const r: any = o.providerRef ? await utilities(c).transaction(o.providerRef) : await utilities(c).find(id);
      const t = r?.transaction ?? r;
      if (t && (!t.referenceId || t.referenceId === id)) await apply(id, billState(t.status), String(t.id ?? o.providerRef ?? ''), c);
    }
    // source « b » : le fournisseur ne documente pas de relecture pour la TV ; l'administrateur est prévenu et tranche.
  } catch (e) { warn('tv.settle_failed', { id, message: (e as Error).message }); }
}

/** Tâche planifiée existante : relit les commandes ouvertes et prévient une seule fois l'administrateur si l'une traîne. */
export async function sweepTv() {
  const c = await tvConfig(); let checked = 0, alerted = 0;
  for (const status of OPEN) for (const d of (await db.collection('tv_orders').where('status', '==', status).limit(50).get()).docs) {
    checked++; await settle(d.id, c);
    const o = (await orderRef(d.id).get()).data()!;
    if (OPEN.includes(o.status) && !o.alerted && Date.now() - o.createdAtMs > 30 * 60_000) {
      await orderRef(d.id).set({ alerted: true }, { merge: true }); alerted++;
      await alertAdmins('TV et cartes cadeaux : commande à vérifier', ['Cette commande n’a pas de résultat certain après 30 minutes. Les fonds du client restent réservés : vérifiez chez le fournisseur puis confirmez ou remboursez depuis l’administration.'], [['Commande', d.id], ['Fournisseur', o.provider], ['Produit', o.title], ['Montant', usd(o.priceUnits)]]);
    }
  }
  return { checked, alerted };
}

/** Actions de l'administrateur après vérification chez le fournisseur. */
export async function adminAction(id: string, action: 'check' | 'confirm' | 'refund') {
  const ref = orderRef(id), c = await tvConfig(); const o = (await ref.get()).data(); if (!o) throw new HttpError(404, 'not_found');
  if (action === 'check') { await settle(id, c); return; }
  if (action === 'confirm') { if (!OPEN.includes(o.status) || o.money !== 'reserved') throw new HttpError(409, 'not_refundable'); await apply(id, 'successful', o.providerRef, c); return; }
  const done = o.money === 'reserved' ? await wallet.finish(id, ref, false, { status: 'refunded', updatedAtMs: Date.now() }) : o.money === 'charged' ? await wallet.refund(id, ref) : false;
  if (!done) throw new HttpError(409, 'not_refundable');
  await ref.set({ status: 'refunded', updatedAtMs: Date.now() }, { merge: true });
  await tell(id, 'Commande remboursée', 'a été remboursée sur votre solde.');
}

/** Ce que l'acheteur voit : jamais le fournisseur, le coût, le code ni le numéro complet. */
export const view = (id: string, o: FirebaseFirestore.DocumentData) => ({ id, kind: o.kind as 'tv' | 'gift', title: o.title, bouquet: o.bouquet, country: o.country, subscriber: o.subscriberMasked, customerName: o.customerName,
  localAmount: o.localAmount, localCurrency: o.localCurrency, serviceUnits: o.baseUnits, providerFeeUnits: o.providerFeeUnits, feeUnits: o.feeUnits, priceUnits: o.priceUnits, status: o.status as Status, hasCode: !!o.hasCode && o.status !== 'refunded', createdAtMs: o.createdAtMs });
export type OrderView = ReturnType<typeof view>;
export type { Source };
