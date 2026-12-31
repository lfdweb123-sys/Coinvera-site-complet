// Appels traduits : création (montant réservé avant tout coût), participation, mesure du son traité, clôture et décompte, forfaits de minutes.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc, dec } from '../apikey';
import { postEntry, readBal, writeBal, Line } from '../ledger';
import { commsConfig, twilioReady } from '../comms/config';
import { twilio } from '../comms/providers';
import { cleanPhone, E164 } from '../comms/pricing';
import { SITE } from '../site';
import { carrierPrice, minutePrice, planCost, ready, sellablePlans, translateConfig, TranslateConfig } from './config';
import { langOf } from './languages';
import { Leg } from './token';

export const sessionRef = (id: string) => db.doc(`translate_sessions/${id}`);
const packRef = (uid: string) => db.doc(`translate_wallets/${uid}`);
const acct = (uid: string, a: string) => `merchant:${uid}:${a}`;
const OPEN = ['waiting', 'active', 'ending'];
export const other = (l: Leg): Leg => (l === 'a' ? 'b' : 'a');
export const MINUTES = [5, 10, 20, 30, 60];

export async function packSeconds(uid: string) { const p = (await packRef(uid).get()).data(); return p && p.expiresAtMs > Date.now() ? { seconds: p.seconds as number, expiresAtMs: p.expiresAtMs as number } : { seconds: 0, expiresAtMs: 0 }; }
export async function listMine(uid: string) {
  const q = (field: string) => db.collection('translate_sessions').where(field, '==', uid).get();
  const [a, b] = await Promise.all([q('ownerId'), q('peerId')]);
  return [...a.docs, ...b.docs].map(d => ({ id: d.id, ...(d.data() as any) })).sort((x, y) => y.createdAtMs - x.createdAtMs);
}
export async function load(uid: string, id: string) {
  if (!/^[\w-]{1,200}$/.test(id)) throw new HttpError(404, 'translate_not_found');
  const s = (await sessionRef(id).get()).data();
  if (!s || (s.ownerId !== uid && s.peerId !== uid)) throw new HttpError(404, 'translate_not_found');
  return { id, ...s } as any;
}
export function view(s: any, uid: string) {
  const owner = s.ownerId === uid;
  return { id: s.id, mode: s.mode, status: s.status, owner, leg: owner ? 'a' : 'b', myLang: owner ? s.langA : s.langB, peerLang: owner ? s.langB : s.langA, maxMinutes: s.maxMinutes, usedMinutes: s.usedMinutes ?? null,
    createdAtMs: s.createdAtMs, history: !!(s.mode === 'app' && s.historyA && s.historyB), joined: !!s.peerId || s.mode === 'phone',
    ...(owner ? { code: s.status === 'waiting' && s.mode === 'app' ? s.code : '', reservedUnits: s.chargeUnits, finalUnits: s.finalUnits ?? null, peerPhone: s.phoneBEnc ? dec(s.phoneBEnc) : '' } : {}) };
}
async function voiceRate(sid: string, tokenEnc: string, phone: string) {
  const c = await commsConfig();
  const r = await fetch(`https://pricing.twilio.com/v1/Voice/Numbers/${encodeURIComponent(phone)}`, { headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${dec(tokenEnc || c.twilioTokenEnc)}`).toString('base64') }, signal: AbortSignal.timeout(15_000), cache: 'no-store' }).catch(() => null);
  const price = r?.ok ? Number((await r.json())?.outbound_call_price?.current_price) : NaN;
  if (!(price > 0)) throw new HttpError(409, 'translate_destination');
  return price;
}
export async function phoneQuote(c: TranslateConfig, myPhone: string, peerPhone: string) {
  const t = await commsConfig();
  if (!c.phoneOn || !E164.test(c.callerId) || !twilioReady(t)) throw new HttpError(403, 'translate_phone_disabled');
  const a = cleanPhone(myPhone), b = cleanPhone(peerPhone);
  if (!E164.test(a) || !E164.test(b) || a === b) throw new HttpError(400, 'translate_phone_invalid');
  const [ra, rb] = [await voiceRate(t.twilioSid, t.twilioTokenEnc, a), await voiceRate(t.twilioSid, t.twilioTokenEnc, b)];
  if (ra > c.maxRateUsd || rb > c.maxRateUsd) throw new HttpError(409, 'translate_destination');
  return { a, b, rateA: carrierPrice(c, ra), rateB: carrierPrice(c, rb) };
}
export async function quote(uid: string, mode: 'app' | 'phone', myPhone = '', peerPhone = '') {
  const c = await translateConfig(); if (!ready(c)) throw new HttpError(403, 'translate_disabled');
  const phone = mode === 'phone' ? await phoneQuote(c, myPhone, peerPhone) : null;
  return { minuteUnits: minutePrice(c).sell, carrierUnits: phone ? phone.rateA.sell + phone.rateB.sell : 0, packSeconds: (await packSeconds(uid)).seconds };
}
export type CreateInput = { requestId: string; mode: 'app' | 'phone'; myLang: string; peerLang: string; maxMinutes: number; history: boolean; consent: boolean; maxPerMinuteUnits: number; myPhone?: string; peerPhone?: string };
export async function createSession(uid: string, b: CreateInput) {
  const id = `${uid}_${b.requestId}`, existing = (await sessionRef(id).get()).data();
  if (existing) return view({ id, ...existing }, uid);
  const c = await translateConfig(); if (!ready(c)) throw new HttpError(403, 'translate_disabled');
  if (!b.consent) throw new HttpError(400, 'translate_consent');
  if (!langOf(b.myLang) || !langOf(b.peerLang) || b.myLang === b.peerLang) throw new HttpError(400, 'translate_languages');
  if (!MINUTES.includes(b.maxMinutes)) throw new HttpError(400, 'invalid_request');
  if ((await listMine(uid)).some(s => s.ownerId === uid && OPEN.includes(s.status))) throw new HttpError(409, 'translate_busy');
  const phone = b.mode === 'phone' ? await phoneQuote(c, b.myPhone ?? '', b.peerPhone ?? '') : null, price = minutePrice(c);
  const carrier = phone ? phone.rateA.sell + phone.rateB.sell : 0;
  if (price.sell + carrier > b.maxPerMinuteUnits) throw new HttpError(409, 'price_changed');
  await db.runTransaction(async tx => {
    if ((await tx.get(sessionRef(id))).exists) return;
    const bal = await readBal(tx, uid), pk = (await tx.get(packRef(uid))).data();
    const packMin = pk && pk.expiresAtMs > Date.now() ? Math.min(b.maxMinutes, Math.floor(pk.seconds / 60)) : 0;
    const amount = (b.maxMinutes - packMin) * price.sell + b.maxMinutes * carrier;
    if (amount > bal.available) throw new HttpError(409, 'insufficient_balance');
    if (amount > 0) {
      postEntry(tx, `tr_reserve_${id}`, uid, 'translate_reserve', [{ account: acct(uid, 'available'), dir: 'debit', amount }, { account: acct(uid, 'translate_reserved'), dir: 'credit', amount }], { orderId: id });
      writeBal(tx, uid, { ...bal, available: bal.available - amount, translate_reserved: (bal.translate_reserved ?? 0) + amount });
    }
    if (packMin) tx.set(packRef(uid), { seconds: pk!.seconds - packMin * 60 }, { merge: true });
    tx.create(sessionRef(id), { ownerId: uid, mode: b.mode, status: 'waiting', langA: b.myLang, langB: b.peerLang, maxMinutes: b.maxMinutes, historyA: b.mode === 'app' && b.history, historyB: false,
      code: crypto.randomBytes(16).toString('base64url'), money: 'reserved', chargeUnits: amount, packMin, minuteSell: price.sell, minuteCost: price.cost,
      ...(phone ? { phoneAEnc: enc(phone.a), phoneBEnc: enc(phone.b), rateA: phone.rateA, rateB: phone.rateB } : {}), secA: 0, secB: 0, createdAtMs: Date.now() });
  });
  if (phone) await dial(id, c, phone.a, phone.b, b.maxMinutes);
  return view({ id, ...(await sessionRef(id).get()).data() }, uid);
}
const voiceUrl = (id: string, leg: Leg) => `${SITE}/api/webhooks/translate/voice?s=${encodeURIComponent(id)}&l=${leg}`;
/** Lance les deux appels. La durée maximale est imposée à l'opérateur : il ne peut pas être facturé plus que ce qui a été réservé. */
async function dial(id: string, c: TranslateConfig, a: string, b: string, maxMinutes: number) {
  const api = twilio(await commsConfig());
  for (const [leg, to] of [['a', a], ['b', b]] as [Leg, string][]) {
    try {
      const r = await api.call({ To: to, From: c.callerId, Url: voiceUrl(id, leg), Method: 'POST', StatusCallback: `${SITE}/api/webhooks/translate/status?s=${encodeURIComponent(id)}&l=${leg}`, StatusCallbackMethod: 'POST', TimeLimit: String(maxMinutes * 60), Timeout: '30' });
      await sessionRef(id).set({ [leg === 'a' ? 'callA' : 'callB']: r.sid }, { merge: true });
    } catch {
      // L'appel n'est pas parti : on raccroche l'autre et on solde (la durée déjà consommée reste due, sinon tout est rendu).
      await sessionRef(id).set({ durB: 0, ...(leg === 'a' ? { durA: 0 } : {}), status: 'ending', endedAtMs: Date.now() }, { merge: true });
      await hangup(id); await settle(id).catch(() => {});
      throw new HttpError(502, 'translate_call_failed');
    }
  }
}
export async function hangup(id: string) {
  const s = (await sessionRef(id).get()).data(); if (!s || s.mode !== 'phone') return;
  const api = twilio(await commsConfig());
  for (const sid of [s.callA, s.callB]) if (sid) await api.endCall(sid).catch(() => {});
}
export async function join(uid: string, code: string, b: { consent: boolean; history: boolean }) {
  const found = (await db.collection('translate_sessions').where('code', '==', code).get()).docs[0];
  const s = found?.data();
  if (!s || s.mode !== 'app' || !OPEN.includes(s.status) || s.status === 'ending') throw new HttpError(404, 'translate_not_found');
  if (s.ownerId === uid) return { id: found.id };
  if (!b.consent) throw new HttpError(400, 'translate_consent');
  await db.runTransaction(async tx => {
    const cur = (await tx.get(sessionRef(found.id))).data()!;
    if (cur.peerId && cur.peerId !== uid) throw new HttpError(409, 'translate_full');
    tx.update(sessionRef(found.id), { peerId: uid, historyB: b.history });
  });
  return { id: found.id };
}
/** Présence d'un côté et secondes de son envoyées à la traduction. Renvoie l'état de l'appel. */
export async function touch(id: string, leg: Leg, conn: string, addSec: number, claim = false) {
  return db.runTransaction(async tx => {
    const s = (await tx.get(sessionRef(id))).data(); if (!s) return null;
    const L = leg.toUpperCase(), O = other(leg).toUpperCase(), now = Date.now();
    if (!claim && s['conn' + L] !== conn) return null;   // remplacé par une nouvelle connexion du même côté
    const patch: Record<string, unknown> = { ['sec' + L]: (s['sec' + L] ?? 0) + addSec, ['alive' + L]: now, ['conn' + L]: conn };
    if (s.status === 'waiting' && now - (s['alive' + O] ?? 0) < 15_000) { patch.status = 'active'; patch.activeAtMs = now; }
    tx.update(sessionRef(id), patch);
    return { ...s, ...patch, id } as any;
  });
}
/** Décompte final, une seule fois : minutes réellement traitées + téléphone réellement consommé ; le reste revient sur le solde (ou sur le forfait). */
export async function settle(id: string) {
  return db.runTransaction(async tx => {
    const s = (await tx.get(sessionRef(id))).data(); if (!s || s.money !== 'reserved') return false;
    if (s.mode === 'phone' && (s.durA === undefined || s.durB === undefined)) return false;
    const uid = s.ownerId as string, bal = await readBal(tx, uid), pk = (await tx.get(packRef(uid))).data();
    const minutes = Math.min(s.maxMinutes, Math.ceil(Math.max(s.secA ?? 0, s.secB ?? 0) / 60));
    const billed = Math.max(0, minutes - s.packMin);
    let charge = billed * s.minuteSell, cost = billed * s.minuteCost;
    if (s.mode === 'phone') for (const [dur, rate] of [[s.durA, s.rateA], [s.durB, s.rateB]] as const) { const m = Math.min(s.maxMinutes, Math.ceil(dur / 60)); charge += m * rate.sell; cost += m * rate.cost; }
    const C = s.chargeUnits as number; charge = Math.min(C, charge); cost = Math.min(charge, cost);
    if (C > 0) {
      const lines: Line[] = [{ account: acct(uid, 'translate_reserved'), dir: 'debit', amount: C }];
      if (C > charge) lines.push({ account: acct(uid, 'available'), dir: 'credit', amount: C - charge });
      if (cost) lines.push({ account: 'central:funds', dir: 'credit', amount: cost });
      if (charge > cost) lines.push({ account: 'platform:revenue', dir: 'credit', amount: charge - cost });
      postEntry(tx, `tr_done_${id}`, uid, charge ? 'translate_done' : 'translate_release', lines, { orderId: id });
      writeBal(tx, uid, { ...bal, translate_reserved: (bal.translate_reserved ?? 0) - C, available: bal.available + (C - charge), translate_spent: (bal.translate_spent ?? 0) + charge });
    }
    const unused = s.packMin - Math.min(s.packMin, minutes);
    if (unused > 0) tx.set(packRef(uid), { seconds: (pk?.seconds ?? 0) + unused * 60 }, { merge: true });
    tx.update(sessionRef(id), { status: 'ended', money: charge ? 'charged' : 'released', finalUnits: charge, usedMinutes: minutes, endedAtMs: s.endedAtMs ?? Date.now() });
    return true;
  });
}
export async function stop(uid: string, id: string) {
  const s = await load(uid, id);
  if (OPEN.includes(s.status)) {
    await sessionRef(id).set({ status: 'ending', endedAtMs: Date.now() }, { merge: true });
    if (s.mode === 'phone') await hangup(id); else await settle(id);
  }
  return view(await load(uid, id), uid);
}
/** Fin d'un des deux appels téléphoniques (notification signée de l'opérateur). */
export async function callEnded(id: string, leg: Leg, seconds: number) {
  const s = (await sessionRef(id).get()).data(); if (!s || s.mode !== 'phone') return;
  await sessionRef(id).set({ [leg === 'a' ? 'durA' : 'durB']: Math.max(0, seconds), ...(s.status === 'ended' ? {} : { status: 'ending', endedAtMs: s.endedAtMs ?? Date.now() }) }, { merge: true });
  const now = (await sessionRef(id).get()).data()!;
  if (now.durA === undefined || now.durB === undefined) await hangup(id); else await settle(id);
}
export async function buyPlan(uid: string, planId: string, requestId: string, maxUnits: number) {
  const c = await translateConfig(); if (!ready(c)) throw new HttpError(403, 'translate_disabled');
  const p = sellablePlans(c).find(x => x.id === planId); if (!p) throw new HttpError(409, 'translate_plan_unavailable');
  const price = Math.round(p.priceUsd * 1e6), cost = Math.min(price, planCost(c, p)), ref = db.doc(`translate_purchases/${uid}_${requestId}`);
  if (price > maxUnits) throw new HttpError(409, 'price_changed');
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) return;
    const bal = await readBal(tx, uid), pk = (await tx.get(packRef(uid))).data();
    if (price > bal.available) throw new HttpError(409, 'insufficient_balance');
    const lines: Line[] = [{ account: acct(uid, 'available'), dir: 'debit', amount: price }, { account: 'central:funds', dir: 'credit', amount: cost }];
    if (price > cost) lines.push({ account: 'platform:revenue', dir: 'credit', amount: price - cost });
    postEntry(tx, `tr_plan_${uid}_${requestId}`, uid, 'translate_plan', lines, { orderId: ref.id });
    writeBal(tx, uid, { ...bal, available: bal.available - price, translate_spent: (bal.translate_spent ?? 0) + price });
    const now = Date.now(), live = pk && pk.expiresAtMs > now;
    tx.set(packRef(uid), { seconds: (live ? pk!.seconds : 0) + p.minutes * 60, expiresAtMs: Math.max(live ? pk!.expiresAtMs : 0, now + p.days * 86400_000) });
    tx.create(ref, { merchantId: uid, planId, name: p.name, minutes: p.minutes, chargeUnits: price, createdAtMs: now });
  });
  return packSeconds(uid);
}
/** Tâche périodique : solde les appels abandonnés (personne n'a rejoint, connexions perdues, notification manquée). */
export async function sweepTranslate() {
  const rows = (await db.collection('translate_sessions').where('money', '==', 'reserved').get()).docs; let closed = 0;
  for (const d of rows) {
    const s = d.data(), now = Date.now(), seen = Math.max(s.aliveA ?? 0, s.aliveB ?? 0, s.createdAtMs);
    const over = now - s.createdAtMs > (s.maxMinutes + 30) * 60_000;
    if (s.mode === 'phone') {
      if (!(over || (s.status === 'ending' && now - s.endedAtMs > 180_000) || (s.status === 'waiting' && now - s.createdAtMs > 10 * 60_000))) continue;
      const api = twilio(await commsConfig()), patch: Record<string, unknown> = { status: 'ending', endedAtMs: s.endedAtMs ?? now };
      await hangup(d.id);
      let known = true;
      for (const [k, sid] of [['durA', s.callA], ['durB', s.callB]] as const) if (s[k] === undefined) {
        if (!sid) { patch[k] = 0; continue; }
        const r = await api.getCall(sid).catch(() => null);
        if (r && ['completed', 'busy', 'failed', 'no-answer', 'canceled'].includes(r.status)) patch[k] = Number(r.duration) || 0; else known = false;
      }
      await sessionRef(d.id).set(patch, { merge: true }); if (!known) continue;
    } else if (!(over || s.status === 'ending' || (now - seen > (s.status === 'waiting' ? 30 : 3) * 60_000))) continue;
    if (await settle(d.id)) closed++;
  }
  // Morceaux de son jamais remis (correspondant parti) : effacés.
  for (const d of (await db.collection('translate_box').where('atMs', '<', Date.now() - 10 * 60_000).limit(500).get()).docs) await d.ref.delete();
  return { closed };
}
