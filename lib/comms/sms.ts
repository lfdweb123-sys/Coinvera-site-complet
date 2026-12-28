// SMS sortants, entrants et WhatsApp : chiffrage, envoi débité du portefeuille, statuts et réception.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { notify } from '../audit';
import { notifyMerchant } from '../webhooks';
import { warn } from '../log';
import { SITE } from '../site';
import { CommsConfig, clicksendReady, commsConfig, twilioReady } from './config';
import { clicksend, Provider, ProviderError, ProviderUnknown, twilio } from './providers';
import { finish, refund, reserve } from './money';
import { cleanPhone, E164, segments, sellUnits } from './pricing';
export const msgRef = (id: string) => db.doc(`comms_messages/${id}`);
export const contactRef = (uid: string, phone: string) => db.doc(`comms_contacts/${uid}_${phone.replace('+', '')}`);
export type Channel = 'sms' | 'whatsapp';
export async function ownedNumber(uid: string, phone: string) {
  const s = await db.collection('comms_numbers').where('merchantId', '==', uid).get();
  return s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).find(n => n.number === phone && n.status === 'active');
}
type Quote = { provider: Provider; from: string; costUnits: number; priceUnits: number; segments: number; templateSid?: string };
async function twilioCost(c: CommsConfig, to: string, body: string) {
  const t = twilio(c), country = String((await t.lookup(to)).country_code ?? '');
  if (!/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'invalid_phone');
  const p = await t.smsPricing(country);
  if (String(p.price_unit ?? '').toUpperCase() !== 'USD') throw new HttpError(503, 'sms_unavailable');
  // Le prix varie selon l'opérateur du destinataire : on retient le plus élevé du pays pour ne jamais vendre à perte.
  const all = (p.outbound_sms_prices ?? []).flatMap((o: any) => o.prices ?? []).map((x: any) => Number(x.current_price)).filter((n: number) => n > 0);
  if (!all.length) throw new HttpError(409, 'destination_unsupported');
  return Math.ceil(Math.max(...all) * 1e6) * segments(body);
}
/** Choisit le fournisseur : celui du numéro expéditeur, sinon le moins cher parmi ceux disponibles. */
export async function quoteSms(uid: string, o: { to: string; body: string; from?: string }): Promise<Quote> {
  const c = await commsConfig(), to = cleanPhone(o.to);
  if (!E164.test(to)) throw new HttpError(400, 'invalid_phone');
  const mine = o.from ? await ownedNumber(uid, o.from) : null;
  if (o.from && !mine) throw new HttpError(403, 'sender_not_owned');
  const tries: Array<() => Promise<{ provider: Provider; from: string; costUnits: number }>> = [];
  if (twilioReady(c) && (mine ? mine.provider === 'twilio' : !!c.defaultSender)) tries.push(async () => ({ provider: 'twilio', from: mine?.number ?? c.defaultSender, costUnits: await twilioCost(c, to, o.body) }));
  if (clicksendReady(c) && (!mine || mine.provider === 'clicksend')) tries.push(async () => {
    const r = await clicksend(c).price([{ to, body: o.body, ...(mine ? { from: mine.number } : {}) }]);
    const cur = String(r?.data?._currency?.currency_name_short ?? 'USD'), price = Number(r?.data?.total_price);
    if (cur !== 'USD' || !(price > 0)) throw new HttpError(409, 'destination_unsupported');
    return { provider: 'clicksend', from: mine?.number ?? '', costUnits: Math.ceil(price * 1e6) };
  });
  if (!tries.length) throw new HttpError(503, 'sms_unavailable');
  const res = await Promise.allSettled(tries.map(f => f()));
  const ok = res.flatMap(r => (r.status === 'fulfilled' ? [r.value] : [])).sort((a, b) => a.costUnits - b.costUnits);
  if (!ok.length) { const e = (res[0] as PromiseRejectedResult).reason; throw e instanceof HttpError ? e : new HttpError(502, 'provider_unavailable'); }
  return { ...ok[0], priceUnits: sellUnits(ok[0].costUnits, c.marginBps, c.minMarginUsd), segments: segments(o.body) };
}
async function quoteWhatsapp(uid: string, o: { to: string; from?: string; templateId?: string }): Promise<Quote> {
  const c = await commsConfig(), to = cleanPhone(o.to);
  if (!E164.test(to)) throw new HttpError(400, 'invalid_phone');
  if (!twilioReady(c)) throw new HttpError(503, 'whatsapp_unavailable');
  const mine = o.from ? await ownedNumber(uid, o.from) : null;
  if (!mine?.whatsapp) throw new HttpError(409, 'whatsapp_sender_required');
  const contact = (await contactRef(uid, to).get()).data();
  if (contact?.optOut) throw new HttpError(409, 'recipient_opted_out');
  if (!contact?.optIn) throw new HttpError(409, 'consent_required');
  let templateSid: string | undefined, cost = c.waSessionUsd;
  if (o.templateId) {
    const t = (await db.doc(`comms_templates/${o.templateId}`).get()).data();
    if (!t || t.merchantId !== uid || t.status !== 'approved') throw new HttpError(409, 'template_not_approved');
    templateSid = t.sid; cost = c.waTemplateUsd;
  } else if (!(Date.now() - (contact.lastInbound?.[mine.number.slice(1)] ?? 0) < 24 * 3600_000)) throw new HttpError(409, 'window_closed');   // hors des 24 h : modèle approuvé obligatoire
  if (!(cost > 0)) throw new HttpError(503, 'whatsapp_unavailable');   // tarif non fixé par l'administrateur
  const costUnits = Math.round(cost * 1e6);
  return { provider: 'twilio', from: mine.number, costUnits, priceUnits: sellUnits(costUnits, c.marginBps, c.minMarginUsd), segments: 1, templateSid };
}
export const quote = (uid: string, channel: Channel, o: { to: string; body: string; from?: string; templateId?: string }) => (channel === 'sms' ? quoteSms(uid, o) : quoteWhatsapp(uid, o));
const STATUS: Record<string, string> = { queued: 'queued', accepted: 'queued', scheduled: 'queued', sending: 'sent', sent: 'sent', delivered: 'delivered', read: 'read', undelivered: 'undelivered', failed: 'failed', canceled: 'failed' };
/** Envoie un message. `requestId` rend l'appel idempotent ; `maxUnits` est le prix confirmé par l'utilisateur. */
export async function sendMessage(uid: string, channel: Channel, o: { to: string; body: string; from?: string; templateId?: string; requestId: string; maxUnits?: number }) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(o.requestId)) throw new HttpError(400, 'invalid_request');
  const body = o.body.trim(); if ((!body && !o.templateId) || body.length > 1600) throw new HttpError(400, 'invalid_message');
  const to = cleanPhone(o.to), id = `${uid}_${o.requestId}_${to.slice(1)}`, ref = msgRef(id);
  const prior = (await ref.get()).data(); if (prior) return { id, status: prior.status as string, priceUnits: prior.chargeUnits as number };
  if (channel === 'sms' && (await contactRef(uid, to).get()).data()?.optOut) throw new HttpError(409, 'recipient_opted_out');
  const q = await quote(uid, channel, { ...o, to, body });
  if (o.maxUnits !== undefined && q.priceUnits > o.maxUnits) throw new HttpError(409, 'price_changed');
  await reserve(uid, id, q.priceUnits, ref, { channel, dir: 'out', provider: q.provider, from: q.from, to, peer: to, body, segments: q.segments, costUnits: q.costUnits, status: 'sending' });
  const c = await commsConfig();
  try {
    let providerId = '', status = 'queued';
    if (q.provider === 'twilio') {
      const wa = channel === 'whatsapp' ? 'whatsapp:' : '';
      const m = await twilio(c).send({ To: wa + to, From: wa + q.from, StatusCallback: `${SITE}/api/webhooks/twilio/status`, ...(q.templateSid ? { ContentSid: q.templateSid } : { Body: body }) });
      providerId = String(m.sid ?? ''); status = STATUS[String(m.status)] ?? 'queued';
      if (!providerId) throw new ProviderUnknown('no_sid');
    } else {
      const r = await clicksend(c).send([{ to, body, ...(q.from ? { from: q.from } : {}), source: 'coinvera', custom_string: id }]);
      const m = r?.data?.messages?.[0]; if (!m) throw new ProviderUnknown('no_message');
      if (m.status !== 'SUCCESS') throw new ProviderError(400, String(m.status), String(m.status));
      providerId = String(m.message_id); status = 'sent';
    }
    await finish(id, ref, true, { providerId, status });
    if (providerId) await db.doc(`comms_refs/${q.provider}_${providerId}`).set({ message: id });
    return { id, status, priceUnits: q.priceUnits };
  } catch (e) {
    if (e instanceof ProviderError) { await finish(id, ref, false, { status: 'failed', error: e.code, errorDetail: e.detail }); return { id, status: 'failed', priceUnits: 0, error: e.code }; }
    warn('comms.send_unknown', { id, message: (e as Error).message }); await ref.set({ status: 'review' }, { merge: true });   // issue incertaine : relue par le cron
    return { id, status: 'review', priceUnits: q.priceUnits };
  }
}
export async function applyStatus(provider: Provider, providerId: string, status: string, errorCode?: string) {
  const ref = (await db.doc(`comms_refs/${provider}_${providerId.replace(/\//g, '')}`).get()).data(); if (!ref) return;
  const doc = msgRef(ref.message), m = (await doc.get()).data(); if (!m) return;
  const rank = ['sending', 'review', 'queued', 'sent', 'undelivered', 'failed', 'delivered', 'read'];
  if (rank.indexOf(status) <= rank.indexOf(m.status)) return;   // les notifications peuvent arriver dans le désordre
  await doc.set({ status, ...(errorCode ? { error: errorCode } : {}), updatedAtMs: Date.now() }, { merge: true });
  if (status === 'failed' && provider === 'twilio') await refund(ref.message, doc);   // un envoi « failed » n'est pas facturé par le fournisseur (« undelivered » l'est)
  await notifyMerchant(m.merchantId, `${m.channel}.status`, { id: ref.message, to: m.to, status });
}
/** Message reçu : rattaché au propriétaire du numéro destinataire. Un même message n'est enregistré qu'une fois. */
export async function receive(provider: Provider, channel: Channel, o: { providerId: string; from: string; to: string; body: string }) {
  const to = cleanPhone(o.to), from = cleanPhone(o.from);
  const n = (await db.collection('comms_numbers').where('number', '==', to).get()).docs.map(d => d.data()).find(x => x.status !== 'released' && x.status !== 'failed');
  if (!n) { warn('comms.inbound_unrouted', { provider }); return false; }
  const uid = n.merchantId as string, id = `in_${provider}_${crypto.createHash('sha256').update(o.providerId || `${from}|${to}|${o.body}`).digest('hex').slice(0, 32)}`;
  try { await msgRef(id).create({ merchantId: uid, channel, dir: 'in', provider, from, to, peer: from, body: o.body.slice(0, 4000), status: 'received', providerId: o.providerId, chargeUnits: 0, createdAtMs: Date.now() }); } catch { return false; }
  const word = o.body.trim().toUpperCase();
  await contactRef(uid, from).set({ merchantId: uid, phone: from, ...(channel === 'whatsapp' ? { lastInbound: { [to.slice(1)]: Date.now() } } : {}),
    ...(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'ARRET', 'ARRÊT'].includes(word) ? { optOut: true } : {}), ...(word === 'START' ? { optOut: false } : {}) }, { merge: true });
  await notify(uid, channel === 'sms' ? 'Nouveau SMS' : 'Nouveau message WhatsApp', `De ${from} : ${o.body.slice(0, 120)}`).catch(() => {});
  await notifyMerchant(uid, `${channel}.received`, { id, from, to, body: o.body });
  return true;
}
/** Envois à l'issue incertaine : retrouvés chez le fournisseur (débités), sinon rendus après 1 h. */
export async function sweepMessages() {
  const s = await db.collection('comms_messages').where('status', 'in', ['review', 'sending']).limit(50).get(); let done = 0;
  const c = await commsConfig();
  for (const d of s.docs) {
    const m = d.data(); if (Date.now() - m.createdAtMs < 2 * 60_000) continue;
    try {
      if (m.provider === 'twilio') {
        const wa = m.channel === 'whatsapp' ? 'whatsapp:' : '';
        const hit = ((await twilio(c).recent(wa + m.to)).messages ?? []).find((x: any) => x.from === wa + m.from && x.body === m.body && Math.abs(Date.parse(x.date_created) - m.createdAtMs) < 10 * 60_000);
        if (hit) { await finish(d.id, d.ref, true, { providerId: hit.sid, status: STATUS[hit.status] ?? 'sent' }); await db.doc(`comms_refs/twilio_${hit.sid}`).set({ message: d.id }); done++; continue; }
        if (Date.now() - m.createdAtMs > 3600_000) { await finish(d.id, d.ref, false, { status: 'failed', error: 'not_sent' }); done++; }
      } else if (Date.now() - m.createdAtMs > 24 * 3600_000) { await finish(d.id, d.ref, false, { status: 'failed', error: 'not_confirmed' }); done++; }
    } catch (e) { warn('comms.sweep_failed', { id: d.id, message: (e as Error).message }); }
  }
  return done;
}
