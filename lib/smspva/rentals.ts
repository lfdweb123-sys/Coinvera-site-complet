import { notifyQuiet } from '../audit';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpError } from '../auth';
import { audit, notify } from '../audit';
import { db } from '../firebase-admin';
import { postEntry, readBal, writeBal } from '../ledger';
import { warn } from '../log';
import * as rent from './rental';
import { Period } from './rental';
import { providerText, smspvaEnabled, SpvError } from './api';
import { chargeFor, countryName, toUnitsOrNull } from './catalog';
import { alertOnce, assertProviderFunds, publicError, userRows } from './orders';
// Location de numéros SMSPVA à la semaine ou au mois (API rent.php), payée uniquement avec le solde disponible.
//   Écritures en partie double (mêmes comptes que les numéros de vérification) :
//     réservation  available → smspva_reserved      règlement (numéro délivré) smspva_reserved → platform:revenue      échec / aucun numéro  smspva_reserved → available
//   Contrairement à une vérification, le prix d'une location est dû dès que le numéro est livré : règlement immédiat. Un refus ou un échec certain de SMSPVA rembourse aussitôt.
//   `create` et `prolong` débitent le compte SMSPVA : jamais rejoués automatiquement. Réponse perdue = « review » : on cherche la commande dans la liste SMSPVA (service + échéance, jamais déjà attribuée),
//   sinon remboursement après 20 minutes (prolongation : 10 minutes, sauf échéance repoussée).
//   `provider` est toujours transmis : sans lui, SMSPVA choisit l'opérateur au coût LE PLUS ÉLEVÉ, et le prix affiché ne serait plus celui payé.
//   Documents : `smspva_rentals`, kind « rent » (la location) ou « prolong » (une prolongation, rattachée par parentId).
const MIN = 60_000, STUCK_MS = 3 * MIN, LOST_MS = 20 * MIN, LOST_PROLONG_MS = 10 * MIN, LOCK_MS = 60_000, DAY = 86_400;
const col = 'smspva_rentals';
const rref = (id: string) => db.doc(`${col}/${id}`);
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);
const secs = (u: number) => (u > 1e12 ? Math.floor(u / 1000) : u);   // SMSPVA donne l'échéance en secondes ; on tolère des millisecondes
const days = (dtype: Period, dcount: number) => (dtype === 'week' ? 7 : 30) * dcount;
const OK_SERVICE = /^[A-Za-z0-9_-]{1,40}$/, OK_COUNTRY = /^[A-Za-z0-9_-]{2,12}$/, OK_OPERATOR = /^[A-Za-z0-9_.-]{1,60}$/;
export const RENT_LIMITS = { week: 4, month: 12 } as const;   // durées proposées : jusqu'à 4 semaines ou 12 mois (SMSPVA refuse ce qu'il ne propose pas : remboursement)

export type RentalInput = { ref: string; country: string; service: string; dtype: Period; dcount: number; operator?: string };

// ---------------------------------------------------------------------------------------------- Catalogue
const cache = new Map<string, { at: number; v: any }>();
const cached = async <T>(k: string, fn: () => Promise<T>): Promise<T> => { const c = cache.get(k); if (c && Date.now() - c.at < 2 * MIN) return c.v; const v = await fn(); cache.set(k, { at: Date.now(), v }); return v; };
export const clearRentalCache = () => cache.clear();
export const rentalCountries = () => cached('c', async () => (await rent.getCountries()).map(c => { const n = countryName(c.code); return { code: c.code, name: n && n !== c.code ? n : c.name }; }).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
type Tariff = { name: string; count: number; providerUnits: number };
async function tariffs(country: string, dtype: Period, dcount: number) {
  const r = await cached(`d:${country}:${dtype}:${dcount}`, () => rent.getDataWithProviders({ country, dtype, dcount, operatorPrices: true }));
  const out = new Map<string, { name: string; ops: Tariff[] }>();
  for (const s of r.services ?? []) {
    const ops: Tariff[] = Object.entries(s.operator_prices ?? {}).map(([name, t]) => ({ name, count: Number(s.count?.[name] ?? 0), providerUnits: toUnitsOrNull(t?.total_price) ?? 0 })).filter(o => o.providerUnits > 0 && o.count > 0).sort((a, b) => a.providerUnits - b.providerUnits);
    out.set(s.service, { name: s.name, ops });
  }
  return out;
}
/** Services louables dans un pays pour une durée : prix de vente (marge comprise) par opérateur, du moins cher au plus cher. */
export async function rentalCatalog(country: string, dtype: Period, dcount: number) {
  const t = await tariffs(country, dtype, dcount);
  return [...t.entries()].filter(([, v]) => v.ops.length).map(([service, v]) => ({
    service, name: v.name, count: v.ops.reduce((a, o) => a + o.count, 0), priceUsd: (chargeFor(v.ops[0].providerUnits) / 1e6).toFixed(2),
    operators: v.ops.map(o => ({ name: o.name, count: o.count, priceUsd: (chargeFor(o.providerUnits) / 1e6).toFixed(2) })),
  })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
async function quoteRental(i: RentalInput) {
  const t = (await tariffs(i.country, i.dtype, i.dcount)).get(i.service);
  const op = i.operator ? t?.ops.find(o => o.name === i.operator) : t?.ops[0];   // sans choix : l'opérateur disponible le moins cher
  if (!t || !op) throw new SpvError('no_free_phones', true, 200, 'no_offer_for_service');
  return { operator: op.name, providerUnits: op.providerUnits, chargeUnits: chargeFor(op.providerUnits), serviceName: t.name };
}

// ---------------------------------------------------------------------------------------------- Vue
export function view(id: string, o: any) {
  const until = num(o.until) ? secs(num(o.until)) * 1000 : null;
  return {
    id, kind: 'rent' as const, service: o.service, serviceName: o.serviceName ?? o.service, country: o.country, countryName: countryName(o.country), operator: o.operator ?? null, dtype: o.dtype, dcount: o.dcount,
    status: o.status, phone: o.status === 'active' || o.status === 'expired' ? (o.pnumber ? (String(o.ccode ?? '').startsWith('+') ? o.ccode : '+' + (o.ccode ?? '')) + o.pnumber : null) : null,
    until, canProlong: o.status === 'active' && o.canProlong !== false, hasNewSms: !!o.hasNewSms, messages: Array.isArray(o.messages) ? o.messages : [],
    priceUsd: (num(o.chargeUnits) / 1e6).toFixed(2), error: o.error ?? null, providerError: o.providerError ?? null, refunded: !!o.refunded, createdAt: o.requestedAt ?? 0,
  };
}

// ---------------------------------------------------------------------------------------------- Écritures comptables
async function claim(id: string, statuses: string[]) {
  return db.runTransaction(async tx => {
    const o = (await tx.get(rref(id))).data(); const now = Date.now(); if (!o || !statuses.includes(o.status) || num(o.lockUntil) > now) return null;
    tx.update(rref(id), { lockUntil: now + LOCK_MS }); return o;
  });
}
const unlock = (id: string) => rref(id).update({ lockUntil: 0 }).catch(() => {});
/** Règle une réservation en revenu (une seule fois : statut reserved/review exigé). */
async function settle(id: string, newStatus: 'active' | 'done', patch: Record<string, unknown>) {
  return db.runTransaction(async tx => {
    const ref = rref(id); const o = (await tx.get(ref)).data(); if (!o || !['reserved', 'review'].includes(o.status)) return false;
    const bal = await readBal(tx, o.merchantId), c = num(o.chargeUnits);
    postEntry(tx, `svr_done_${id}`, o.merchantId, 'smspva_settle', [{ account: `merchant:${o.merchantId}:smspva_reserved`, dir: 'debit', amount: c }, { account: 'platform:revenue', dir: 'credit', amount: c }], { rentalId: id });
    writeBal(tx, o.merchantId, { ...bal, smspva_reserved: num(bal.smspva_reserved) - c, smspva_spent: num(bal.smspva_spent) + c });
    tx.update(ref, { ...patch, status: newStatus, lockUntil: 0, updatedAt: Date.now() }); return true;
  });
}
export async function release(id: string, reason: string) {
  let uid = '', kind = '';
  const done = await db.runTransaction(async tx => {
    const ref = rref(id); const o = (await tx.get(ref)).data(); if (!o || !['reserved', 'review'].includes(o.status)) return false;
    const bal = await readBal(tx, o.merchantId), c = num(o.chargeUnits); uid = o.merchantId; kind = o.kind;
    postEntry(tx, `svr_release_${id}`, o.merchantId, 'smspva_release', [{ account: `merchant:${o.merchantId}:smspva_reserved`, dir: 'debit', amount: c }, { account: `merchant:${o.merchantId}:available`, dir: 'credit', amount: c }], { rentalId: id, reason });
    writeBal(tx, o.merchantId, { ...bal, smspva_reserved: num(bal.smspva_reserved) - c, available: num(bal.available) + c });
    tx.update(ref, { status: 'failed', error: reason, refunded: true, refundedAt: Date.now(), lockUntil: 0, updatedAt: Date.now() }); return true;
  });
  if (done) await notify(uid, kind === 'prolong' ? 'Prolongation non effectuée' : 'Location non effectuée', 'Le montant a été remis sur votre solde.').catch(() => {});
  return done;
}

// ---------------------------------------------------------------------------------------------- Location
export async function createRental(uid: string, i: RentalInput) {
  if (!smspvaEnabled()) throw new HttpError(503, 'smspva_disabled');
  if (!OK_SERVICE.test(i.service) || !OK_COUNTRY.test(i.country) || (i.operator && !OK_OPERATOR.test(i.operator)) || !['week', 'month'].includes(i.dtype) || !Number.isInteger(i.dcount) || i.dcount < 1 || i.dcount > RENT_LIMITS[i.dtype]) throw new HttpError(400, 'invalid_request');
  const id = `${uid}_${i.ref}`; const prior = await rref(id).get(); if (prior.exists) return view(id, prior.data());   // même référence = même commande
  let q: Awaited<ReturnType<typeof quoteRental>>;
  try { q = await quoteRental(i); await assertProviderFunds(q.providerUnits); }
  catch (e) { if (e instanceof SpvError) { const [s, c] = publicError(e.code === 'order_not_found' ? 'bad_request' : e.code); throw new HttpError(s, c, { providerError: providerText(e) }); } throw e; }
  const now = Date.now();
  await db.runTransaction(async tx => {
    if ((await tx.get(rref(id))).exists) return;
    const bal = await readBal(tx, uid); const avail = num(bal.available); if (avail < q.chargeUnits) throw new HttpError(402, 'insufficient_balance');
    postEntry(tx, `svr_reserve_${id}`, uid, 'smspva_reserve', [{ account: `merchant:${uid}:available`, dir: 'debit', amount: q.chargeUnits }, { account: `merchant:${uid}:smspva_reserved`, dir: 'credit', amount: q.chargeUnits }], { rentalId: id });
    writeBal(tx, uid, { ...bal, available: avail - q.chargeUnits, smspva_reserved: num(bal.smspva_reserved) + q.chargeUnits });
    tx.create(rref(id), { merchantId: uid, kind: 'rent', service: i.service, serviceName: q.serviceName, country: i.country, dtype: i.dtype, dcount: i.dcount, operator: q.operator, status: 'reserved', chargeUnits: q.chargeUnits, quotedProviderUnits: q.providerUnits, requestedAt: now, updatedAt: now, lockUntil: 0, createdAt: FieldValue.serverTimestamp() });
  });
  return buy(id);
}
async function buy(id: string) {
  const o = await claim(id, ['reserved']); if (!o) return view(id, (await rref(id).get()).data());
  try {
    const c = await rent.create({ dtype: o.dtype, dcount: o.dcount, country: o.country, service: o.service, provider: o.operator, partnerKey: process.env.SMSPVA_PARTNER_KEY?.trim() || undefined });
    if (!c || !Number(c.id) || !c.pnumber) throw new SpvError('provider_unavailable', false, 200, 'unreadable_create_response');   // succès annoncé mais réponse inutilisable : issue incertaine
    await attach(id, c);
  } catch (e) {
    if (e instanceof SpvError && !e.definitive) { await rref(id).update({ status: 'review', error: e.code, providerError: providerText(e), lockUntil: 0, updatedAt: Date.now() }); warn('smspva.rental_uncertain', { rentalId: id, code: e.code, detail: e.detail }); await reconcile(id).catch(() => {}); return view(id, (await rref(id).get()).data()); }
    const code = e instanceof SpvError ? e.code : 'provider_unauthorized';
    const real = providerText(e); if (real) await rref(id).update({ providerError: real }).catch(() => {});
    await release(id, code);
    if (e instanceof SpvError && e.code === 'provider_balance') await alertOnce('balance', 'Compte SMSPVA à recharger', ['SMSPVA a refusé une location de numéro : solde insuffisant. L’utilisateur a été remboursé automatiquement.', 'Rechargez le compte SMSPVA pour rétablir le service.'], await userRows(rref, id));
    if (!(e instanceof SpvError)) throw e;
    const [status, pub] = publicError(e.code); throw new HttpError(status, pub, real ? { providerError: real } : undefined);
  }
  await unlock(id); return view(id, (await rref(id).get()).data());
}
async function attach(id: string, c: { id: number; pnumber: string; ccode: string; until: number }) {
  const ok = await settle(id, 'active', { providerId: Number(c.id), pnumber: String(c.pnumber).replace(/\D/g, ''), ccode: String(c.ccode ?? ''), until: num(Number(c.until)), canProlong: true, error: null });
  if (ok) await activateOne(id, Number(c.id));
}
/** SMSPVA exige `activate` avant de livrer des SMS : idempotent, refait à chaque synchronisation tant qu'il n'a pas réussi. */
async function activateOne(id: string, providerId: number) { try { await rent.activate(providerId); await rref(id).update({ activated: true }); } catch (e) { warn('smspva.rental_activate', { rentalId: id, detail: e instanceof SpvError ? e.detail : String((e as Error)?.message) }); } }

/** Réponse perdue : retrouve la commande dans la liste SMSPVA (même service, échéance attendue, jamais déjà attribuée) ; sinon remboursement après 20 minutes. */
export async function reconcile(id: string): Promise<'attached' | 'released' | 'pending' | 'skipped'> {
  const o = (await rref(id).get()).data(); if (!o || !['review', 'reserved'].includes(o.status)) return 'skipped';
  const age = Date.now() - num(o.requestedAt);
  if (o.kind === 'prolong') {
    const parent = (await rref(o.parentId).get()).data();
    try { const l = (await rent.orders()).find(x => x.id === parent?.providerId); if (l && secs(num(l.until)) > secs(num(o.untilBefore)) + DAY / 2) { await settle(id, 'done', { until: l.until }); await rref(o.parentId).update({ until: l.until, canProlong: l.canprolong !== false, updatedAt: Date.now() }); return 'attached'; } }
    catch { return 'pending'; }
    if (age > LOST_PROLONG_MS) { await release(id, 'purchase_not_found'); return 'released'; } return 'pending';
  }
  if (o.status === 'reserved' && age < STUCK_MS) return 'pending';
  try {
    const expected = secs(num(o.requestedAt) / 1000) + days(o.dtype, o.dcount) * DAY, tol = (o.dcount + 2) * DAY;
    for (const c of await rent.orders()) {
      if (c.scode !== o.service || Math.abs(secs(num(c.until)) - expected) > tol || !c.id) continue;
      if (!(await db.collection(col).where('providerId', '==', Number(c.id)).limit(1).get()).empty) continue;   // déjà attribuée à une autre location : jamais deux fois
      await attach(id, { id: c.id, pnumber: c.pnumber, ccode: c.ccode, until: c.until }); return 'attached';
    }
  } catch { return 'pending'; }
  if (age > LOST_MS) { await release(id, 'purchase_not_found'); return 'released'; }
  return 'pending';
}

// ---------------------------------------------------------------------------------------------- Lecture et synchronisation
export async function getRental(uid: string, id: string) {
  const o = (await rref(id).get()).data(); if (!o || o.merchantId !== uid || o.kind !== 'rent') throw new HttpError(404, 'not_found'); return view(id, o);
}
/** Met à jour les locations de l'utilisateur (échéance, nouveaux SMS, activation, réponses perdues) : à l'ouverture de la liste, sans dépendre d'une tâche planifiée. */
export async function syncMine(uid: string) {
  const s = await db.collection(col).where('merchantId', '==', uid).limit(500).get();
  const mine = s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(o => ['active', 'review', 'reserved'].includes(o.status));
  if (!mine.length) return;
  for (const o of mine.filter(o => o.status !== 'active')) await reconcile(o.id).catch(() => {});
  const act = mine.filter(o => o.kind === 'rent' && o.status === 'active'); if (!act.length) return;
  let list: Awaited<ReturnType<typeof rent.orders>>; try { list = await rent.orders(); } catch { return; }
  for (const o of act.slice(0, 50)) {
    const l = list.find(x => x.id === o.providerId); const now = Date.now(); const patch: Record<string, unknown> = {};
    if (l) { patch.until = l.until; patch.canProlong = l.canprolong !== false; patch.canProlongUntil = num(Number(l.canprolonguntil)) || null; patch.hasNewSms = !!l.hasnewsms; }
    const until = secs(num(l?.until ?? o.until)) * 1000;
    if (until && now > until && (l || now > until + DAY * 1000)) patch.status = 'expired';   // absente de la liste après l'échéance : fermée
    if (Object.keys(patch).length) await rref(o.id).update({ ...patch, updatedAt: now }).catch(() => {});
    if (!o.activated && patch.status !== 'expired') await activateOne(o.id, o.providerId);
    if (l?.hasnewsms && o.activated !== false) await loadSms(o.id, o.providerId).catch(() => {});
  }
}
async function loadSms(id: string, providerId: number) {
  const r = await rent.getSms(providerId);
  const messages = (r?.SmsList ?? []).map(m => ({ text: String(m.text ?? '').slice(0, 1000), sender: String(m.sender ?? '').slice(0, 60), date: num(Number(m.date)) })).sort((a, b) => b.date - a.date).slice(0, 30);
  const o = (await rref(id).get()).data(); const seen = new Set((o?.messages ?? []).map((m: any) => `${m.date}|${m.text}`)); const fresh = messages.filter(m => !seen.has(`${m.date}|${m.text}`));
  await rref(id).update({ messages, hasNewSms: false, smsAt: Date.now() });
  if (o && fresh.length) await notifyQuiet(o.merchantId, 'Nouveau SMS sur votre numéro loué', `${fresh[0].sender} : ${fresh[0].text}`.slice(0, 200), { title: 'Nouveau SMS sur votre numéro loué', body: 'Connectez-vous pour le lire.' }, '/dashboard/smspva');
  return messages;
}
/** Relecture à la demande des SMS d'une location. */
export async function refreshSms(uid: string, id: string) {
  const o = (await rref(id).get()).data(); if (!o || o.merchantId !== uid || o.kind !== 'rent') throw new HttpError(404, 'not_found');
  if (o.status !== 'active') return view(id, o);
  try {
    if (!o.activated) await activateOne(id, o.providerId);
    await loadSms(id, o.providerId);
  } catch (e) { if (e instanceof SpvError) { const [s, c] = publicError(e.code); throw new HttpError(s, c, { providerError: providerText(e) }); } throw e; }
  return view(id, (await rref(id).get()).data());
}

// ---------------------------------------------------------------------------------------------- Prolongation
export type ProlongInput = { ref: string; dtype: Period; dcount: number };
export async function prolongRental(uid: string, rentalId: string, i: ProlongInput) {
  if (!smspvaEnabled()) throw new HttpError(503, 'smspva_disabled');
  if (!['week', 'month'].includes(i.dtype) || !Number.isInteger(i.dcount) || i.dcount < 1 || i.dcount > RENT_LIMITS[i.dtype]) throw new HttpError(400, 'invalid_request');
  const p = (await rref(rentalId).get()).data(); if (!p || p.merchantId !== uid || p.kind !== 'rent') throw new HttpError(404, 'not_found');
  const id = `${uid}_${i.ref}`; const prior = (await rref(id).get()).data(); if (prior) { if (prior.parentId !== rentalId) throw new HttpError(409, 'ref_in_use'); return view(rentalId, p); }
  if (p.status !== 'active' || p.canProlong === false || !p.providerId) throw new HttpError(409, 'rental_not_prolongable');
  let units: number;
  try {
    // Doc SMSPVA : vérifier canprolong / canprolonguntil dans la liste des commandes AVANT prolong ; l'échéance finale ne doit pas dépasser la limite.
    const l = (await rent.orders()).find(x => x.id === p.providerId); const add = days(i.dtype, i.dcount) * DAY;
    if (!l || l.canprolong === false) throw new HttpError(409, 'rental_not_prolongable');
    const lim = num(Number(l.canprolonguntil)); if (lim && secs(num(Number(l.until))) + add > secs(lim)) throw new HttpError(409, 'rental_prolong_too_long');
    const price = await rent.getProlongPrice({ id: p.providerId, days: days(i.dtype, i.dcount) }); units = toUnitsOrNull(price) ?? 0;
    if (!units) throw new SpvError('provider_error', true, 200, 'invalid_prolong_price');
    await assertProviderFunds(units);
  } catch (e) { if (e instanceof SpvError) { const [s, c] = publicError(e.code === 'order_not_found' ? 'bad_request' : e.code); throw new HttpError(s, c, { providerError: providerText(e) }); } throw e; }
  const chargeUnits = chargeFor(units), now = Date.now();
  await db.runTransaction(async tx => {
    if ((await tx.get(rref(id))).exists) return;
    const bal = await readBal(tx, uid); const avail = num(bal.available); if (avail < chargeUnits) throw new HttpError(402, 'insufficient_balance');
    postEntry(tx, `svr_reserve_${id}`, uid, 'smspva_reserve', [{ account: `merchant:${uid}:available`, dir: 'debit', amount: chargeUnits }, { account: `merchant:${uid}:smspva_reserved`, dir: 'credit', amount: chargeUnits }], { rentalId: id, parentId: rentalId });
    writeBal(tx, uid, { ...bal, available: avail - chargeUnits, smspva_reserved: num(bal.smspva_reserved) + chargeUnits });
    tx.create(rref(id), { merchantId: uid, kind: 'prolong', parentId: rentalId, providerId: p.providerId, dtype: i.dtype, dcount: i.dcount, status: 'reserved', chargeUnits, quotedProviderUnits: units, untilBefore: p.until ?? 0, requestedAt: now, updatedAt: now, lockUntil: 0, createdAt: FieldValue.serverTimestamp() });
  });
  await runProlong(id);
  return view(rentalId, (await rref(rentalId).get()).data());
}
async function runProlong(id: string) {
  const o = await claim(id, ['reserved']); if (!o) return;
  try {
    await rent.prolong({ id: o.providerId, dtype: o.dtype, dcount: o.dcount });
    await settle(id, 'done', {});
    try { const l = (await rent.orders()).find(x => x.id === o.providerId); if (l) await rref(o.parentId).update({ until: l.until, canProlong: l.canprolong !== false, updatedAt: Date.now() }); } catch { /* l'échéance sera relue à la prochaine synchronisation */ }
  } catch (e) {
    if (e instanceof SpvError && !e.definitive) { await rref(id).update({ status: 'review', error: e.code, providerError: providerText(e), lockUntil: 0, updatedAt: Date.now() }); warn('smspva.prolong_uncertain', { rentalId: id, detail: e.detail }); await reconcile(id).catch(() => {}); return; }
    const real = providerText(e); if (real) await rref(id).update({ providerError: real }).catch(() => {});
    await release(id, e instanceof SpvError ? e.code : 'provider_unauthorized');
    if (!(e instanceof SpvError)) throw e;
    const [status, pub] = publicError(e.code); throw new HttpError(status, pub, real ? { providerError: real } : undefined);
  }
}

// ---------------------------------------------------------------------------------------------- Remboursement par l'administrateur
/** Rembourse une location (une seule fois). Réservation en cours : libérée. Location réglée : écritures inverses revenu → solde de l'utilisateur, puis suppression de la commande chez SMSPVA (au mieux : le remboursement ne dépend pas de leur réponse). Les prolongations ne sont pas incluses. */
export async function adminRefundRental(adminUid: string, id: string) {
  const o = (await rref(id).get()).data(); if (!o || o.kind !== 'rent') throw new HttpError(404, 'not_found');
  if (['reserved', 'review'].includes(o.status)) { const done = await release(id, 'admin_refund'); await audit(adminUid, 'smspva.rental_refund', { rentalId: id, merchantId: o.merchantId, done }); return { done, providerDeleted: false }; }
  const done = await db.runTransaction(async tx => {
    const ref = rref(id); const d = (await tx.get(ref)).data(); if (!d || !['active', 'expired'].includes(d.status)) return false;
    const bal = await readBal(tx, d.merchantId), c = num(d.chargeUnits);
    postEntry(tx, `svr_refund_${id}`, d.merchantId, 'smspva_refund', [{ account: 'platform:revenue', dir: 'debit', amount: c }, { account: `merchant:${d.merchantId}:available`, dir: 'credit', amount: c }], { rentalId: id, adminUid });
    writeBal(tx, d.merchantId, { ...bal, available: num(bal.available) + c, smspva_spent: Math.max(0, num(bal.smspva_spent) - c) });
    tx.update(ref, { status: 'failed', error: 'admin_refund', refunded: true, refundedAt: Date.now(), updatedAt: Date.now() }); return true;
  });
  let providerDeleted = false;
  if (done && o.providerId && o.status === 'active') { try { await rent.deleteOrder(o.providerId); providerDeleted = true; } catch { /* déjà supprimée ou injoignable : le remboursement est acquis */ } }
  if (done) await notify(o.merchantId, 'Location remboursée', 'Le montant de votre location a été remis sur votre solde.').catch(() => {});
  await audit(adminUid, 'smspva.rental_refund', { rentalId: id, merchantId: o.merchantId, done, providerDeleted }); return { done, providerDeleted };
}

// ---------------------------------------------------------------------------------------------- Filet de sécurité (tâche planifiée)
export async function sweepRentals() {
  const out = { checked: 0, errors: 0 };
  for (const status of ['reserved', 'review']) {
    const s = await db.collection(col).where('status', '==', status).limit(200).get();
    for (const d of s.docs) { try { await reconcile(d.id); out.checked++; } catch (e) { out.errors++; warn('smspva.rental_sweep_error', { rentalId: d.id, error: String((e as Error).message) }); } }
  }
  // Locations en cours : on relit les SMS pour notifier même si l'utilisateur n'est pas sur le site.
  const active = await db.collection(col).where('status', '==', 'active').limit(500).get();
  for (const uid of new Set(active.docs.map(d => d.data().merchantId as string))) { try { await syncMine(uid); } catch (e) { out.errors++; warn('smspva.rental_sync_error', { uid, error: String((e as Error).message) }); } }
  return out;
}
