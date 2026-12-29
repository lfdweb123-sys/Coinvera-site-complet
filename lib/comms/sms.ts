// SMS sortants, entrants et WhatsApp : chiffrage, envoi débité du portefeuille, statuts et réception.
import crypto from 'node:crypto';
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { notify } from '../audit';
import { notifyMerchant } from '../webhooks';
import { warn } from '../log';
import { SITE } from '../site';
import { CommsConfig, clicksendReady, commsConfig, commsRef, twilioReady } from './config';
import { clicksend, Provider, ProviderError, ProviderUnknown, twilio } from './providers';
import { finish, refund, reserve } from './money';
import { cleanPhone, E164, segments, sellUnits } from './pricing';
import { waAccount } from './whatsapp';
export const msgRef = (id: string) => db.doc(`comms_messages/${id}`);
export const contactRef = (uid: string, phone: string) => db.doc(`comms_contacts/${uid}_${phone.replace('+', '')}`);
export type Channel = 'sms' | 'whatsapp';
export async function ownedNumber(uid: string, phone: string) {
  const s = await db.collection('comms_numbers').where('merchantId', '==', uid).get();
  return s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).find(n => n.number === phone && n.status === 'active');
}
type Quote = { provider: Provider; from: string; costUnits: number; priceUnits: number; segments: number; templateSid?: string; country?: string; mine?: any };
async function countryOf(c: CommsConfig, to: string) {
  const country = String((await twilio(c).lookup(to)).country_code ?? '');
  if (!/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'invalid_phone');
  return country;
}
/** Tarif SMS le plus élevé du pays chez Twilio (par segment) : le prix varie selon l'opérateur, on ne vend jamais à perte. */
export async function smsRate(c: CommsConfig, country: string) {
  const p = await twilio(c).smsPricing(country);
  if (String(p.price_unit ?? '').toUpperCase() !== 'USD') throw new HttpError(503, 'sms_unavailable');
  const all = (p.outbound_sms_prices ?? []).flatMap((o: any) => o.prices ?? []).map((x: any) => Number(x.current_price)).filter((n: number) => n > 0);
  if (!all.length) throw new HttpError(409, 'destination_unsupported');
  return Math.ceil(Math.max(...all) * 1e6);
}
/** Choisit le fournisseur : règle du pays, sinon celui du numéro expéditeur, sinon le moins cher parmi ceux disponibles. */
export async function quoteSms(uid: string, o: { to: string; body: string; from?: string; mediaUrl?: string }): Promise<Quote> {
  const c = await commsConfig(), to = cleanPhone(o.to);
  if (!E164.test(to)) throw new HttpError(400, 'invalid_phone');
  const mine = o.from ? await ownedNumber(uid, o.from) : null;
  if (o.from && !mine) throw new HttpError(403, 'sender_not_owned');
  const hasRules = Object.keys(c.countryRules ?? {}).length > 0;
  const country = hasRules && twilioReady(c) ? await countryOf(c, to) : '';
  const rule = country ? c.countryRules[country] : undefined;
  if (rule?.off) throw new HttpError(409, 'destination_unsupported');
  const allow = (p: Provider) => !rule?.provider || rule.provider === p;
  const tries: Array<() => Promise<{ provider: Provider; from: string; costUnits: number; country?: string }>> = [];
  if (twilioReady(c) && allow('twilio') && (mine ? mine.provider === 'twilio' : !!c.defaultSender) && (!o.mediaUrl || c.mmsUsd > 0)) tries.push(async () => {
    const cc = country || await countryOf(c, to);
    return { provider: 'twilio', from: mine?.number ?? c.defaultSender, country: cc, costUnits: o.mediaUrl ? Math.round(c.mmsUsd * 1e6) : (await smsRate(c, cc)) * segments(o.body) };
  });
  if (clicksendReady(c) && allow('clicksend') && (!mine || mine.provider === 'clicksend')) tries.push(async () => {
    const msg = [{ to, body: o.body, ...(o.mediaUrl ? { subject: 'Message' } : {}), ...(mine ? { from: mine.number } : {}) }];
    const r = o.mediaUrl ? await clicksend(c).mmsPrice(o.mediaUrl, msg) : await clicksend(c).price(msg);
    const cur = String(r?.data?._currency?.currency_name_short ?? 'USD'), price = Number(r?.data?.total_price);
    if (cur !== 'USD' || !(price > 0)) throw new HttpError(409, 'destination_unsupported');
    return { provider: 'clicksend', from: mine?.number ?? '', country, costUnits: Math.ceil(price * 1e6) };
  });
  if (!tries.length) throw new HttpError(503, o.mediaUrl ? 'media_unavailable' : 'sms_unavailable');
  const res = await Promise.allSettled(tries.map(f => f()));
  const ok = res.flatMap(r => (r.status === 'fulfilled' ? [r.value] : [])).sort((a, b) => a.costUnits - b.costUnits);
  if (!ok.length) { const e = (res[0] as PromiseRejectedResult).reason; throw e instanceof HttpError ? e : new HttpError(502, 'provider_unavailable'); }
  return { ...ok[0], mine, priceUnits: sellUnits(ok[0].costUnits, rule?.marginBps ?? c.marginBps, c.minMarginUsd), segments: o.mediaUrl ? 1 : segments(o.body) };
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
    if (!t || t.merchantId !== uid || t.status !== 'approved' || (t.account ?? '') !== (mine.waAccount ?? '')) throw new HttpError(409, 'template_not_approved');
    templateSid = t.sid; cost = c.waTemplateUsd;
  } else if (!(Date.now() - (contact.lastInbound?.[mine.number.slice(1)] ?? 0) < 24 * 3600_000)) throw new HttpError(409, 'window_closed');   // hors des 24 h : modèle approuvé obligatoire
  if (!(cost > 0)) throw new HttpError(503, 'whatsapp_unavailable');   // tarif non fixé par l'administrateur
  const costUnits = Math.round(cost * 1e6);
  return { provider: 'twilio', from: mine.number, mine, costUnits, priceUnits: sellUnits(costUnits, c.marginBps, c.minMarginUsd), segments: 1, templateSid };
}
export const quote = (uid: string, channel: Channel, o: { to: string; body: string; from?: string; templateId?: string; mediaUrl?: string }) => (channel === 'sms' ? quoteSms(uid, o) : quoteWhatsapp(uid, o));
const STATUS: Record<string, string> = { queued: 'queued', accepted: 'queued', scheduled: 'scheduled', sending: 'sent', sent: 'sent', delivered: 'delivered', read: 'read', undelivered: 'undelivered', failed: 'failed', canceled: 'failed' };
/** Service de messagerie utilisé pour les envois programmés, créé à la première demande. */
async function scheduling(c: CommsConfig, numberSid: string | undefined, from: string) {
  const t = twilio(c);
  let service = c.messagingServiceSid;
  if (!service) { service = String((await t.createService('Coinvera envois programmés')).sid); await commsRef().set({ messagingServiceSid: service }, { merge: true }); }
  const sid = numberSid || String((await t.owned(from)).incoming_phone_numbers?.[0]?.sid ?? '');
  if (!sid) throw new HttpError(409, 'schedule_unavailable');
  try { await t.addToService(service, sid); } catch (e) { if (!(e instanceof ProviderError && e.code === '21710')) throw new HttpError(409, 'schedule_unavailable'); }   // 21710 : déjà rattaché
  return service;
}
/** Envoie un message. `requestId` rend l'appel idempotent ; `maxUnits` est le prix confirmé par l'utilisateur. */
export async function sendMessage(uid: string, channel: Channel, o: { to: string; body: string; from?: string; templateId?: string; requestId: string; maxUnits?: number; mediaUrl?: string; sendAt?: number }) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(o.requestId)) throw new HttpError(400, 'invalid_request');
  const body = o.body.trim(); if ((!body && !o.templateId && !o.mediaUrl) || body.length > 1600) throw new HttpError(400, 'invalid_message');
  if (o.mediaUrl && !/^https:\/\/[^\s]{4,1000}$/.test(o.mediaUrl)) throw new HttpError(400, 'invalid_file');
  if (o.sendAt !== undefined && (channel !== 'sms' || o.sendAt < Date.now() + 16 * 60_000 || o.sendAt > Date.now() + 35 * 86_400_000)) throw new HttpError(400, 'invalid_schedule');
  const to = cleanPhone(o.to), id = `${uid}_${o.requestId}_${to.slice(1)}`, ref = msgRef(id);
  const prior = (await ref.get()).data(); if (prior) return { id, status: prior.status as string, priceUnits: prior.chargeUnits as number };
  if (channel === 'sms' && (await contactRef(uid, to).get()).data()?.optOut) throw new HttpError(409, 'recipient_opted_out');
  const q = await quote(uid, channel, { ...o, to, body });
  if (o.maxUnits !== undefined && q.priceUnits > o.maxUnits) throw new HttpError(409, 'price_changed');
  const c = await commsConfig(), account = q.mine?.waAccount ? await waAccount(uid, q.mine.waAccount) : undefined;
  const service = o.sendAt && q.provider === 'twilio' ? await scheduling(c, q.mine?.sid, q.from) : '';
  await reserve(uid, id, q.priceUnits, ref, { channel, dir: 'out', provider: q.provider, from: q.from, to, peer: to, body, segments: q.segments, costUnits: q.costUnits, status: 'sending',
    ...(q.country ? { country: q.country } : {}), ...(o.mediaUrl ? { mediaUrl: o.mediaUrl } : {}), ...(o.sendAt ? { sendAt: o.sendAt } : {}), ...(account ? { account: account.sid } : {}) });
  try {
    let providerId = '', status = 'queued';
    if (q.provider === 'twilio') {
      const wa = channel === 'whatsapp' ? 'whatsapp:' : '';
      const m = await twilio(c, account).send({ To: wa + to, From: wa + q.from, StatusCallback: `${SITE}/api/webhooks/twilio/status`,
        ...(q.templateSid ? { ContentSid: q.templateSid } : body ? { Body: body } : {}), ...(o.mediaUrl && !q.templateSid ? { MediaUrl: o.mediaUrl } : {}),
        ...(o.sendAt ? { MessagingServiceSid: service, ScheduleType: 'fixed', SendAt: new Date(o.sendAt).toISOString() } : {}) });
      providerId = String(m.sid ?? ''); status = STATUS[String(m.status)] ?? 'queued';
      if (!providerId) throw new ProviderUnknown('no_sid');
    } else {
      const msg = [{ to, body, ...(q.from ? { from: q.from } : {}), source: 'coinvera', custom_string: id, ...(o.mediaUrl ? { subject: 'Message' } : {}), ...(o.sendAt ? { schedule: Math.floor(o.sendAt / 1000) } : {}) }];
      const r = o.mediaUrl ? await clicksend(c).mmsSend(o.mediaUrl, msg) : await clicksend(c).send(msg);
      const m = r?.data?.messages?.[0]; if (!m) throw new ProviderUnknown('no_message');
      if (m.status !== 'SUCCESS') throw new ProviderError(400, String(m.status), String(m.status));
      providerId = String(m.message_id); status = o.sendAt ? 'scheduled' : 'sent';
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
/** Annule un envoi programmé et rembourse. */
export async function cancelMessage(uid: string, id: string) {
  const ref = msgRef(id), m = (await ref.get()).data(); if (!m || m.merchantId !== uid) throw new HttpError(404, 'not_found');
  if (m.status !== 'scheduled' || !m.providerId) throw new HttpError(409, 'not_cancellable');
  const c = await commsConfig();
  try { if (m.provider === 'twilio') await twilio(c).cancel(m.providerId); else await clicksend(c).cancel(m.providerId); }
  catch (e) { if (e instanceof ProviderError) throw new HttpError(409, 'not_cancellable'); throw new HttpError(502, 'provider_unavailable'); }
  await ref.set({ status: 'canceled' }, { merge: true }); await refund(id, ref);
}
export async function applyStatus(provider: Provider, providerId: string, status: string, errorCode?: string) {
  const ref = (await db.doc(`comms_refs/${provider}_${providerId.replace(/\//g, '')}`).get()).data(); if (!ref) return;
  const doc = msgRef(ref.message), m = (await doc.get()).data(); if (!m) return;
  if (m.status === 'canceled') return;
  const rank = ['sending', 'review', 'scheduled', 'queued', 'sent', 'undelivered', 'failed', 'delivered', 'read'];
  if (rank.indexOf(status) <= rank.indexOf(m.status)) return;   // les notifications peuvent arriver dans le désordre
  await doc.set({ status, ...(errorCode ? { error: errorCode } : {}), updatedAtMs: Date.now() }, { merge: true });
  if (status === 'failed' && provider === 'twilio') await refund(ref.message, doc);   // un envoi « failed » n'est pas facturé par le fournisseur (« undelivered » l'est)
  await notifyMerchant(m.merchantId, `${m.channel}.status`, { id: ref.message, to: m.to, status });
}
/** Message reçu : rattaché au propriétaire du numéro destinataire. Un même message n'est enregistré qu'une fois. */
export async function receive(provider: Provider, channel: Channel, o: { providerId: string; from: string; to: string; body: string; media?: { url: string; type: string }[] }) {
  const to = cleanPhone(o.to), from = cleanPhone(o.from);
  const n = (await db.collection('comms_numbers').where('number', '==', to).get()).docs.map(d => d.data()).find(x => x.status !== 'released' && x.status !== 'failed');
  if (!n) { warn('comms.inbound_unrouted', { provider }); return false; }
  const uid = n.merchantId as string, id = `in_${provider}_${crypto.createHash('sha256').update(o.providerId || `${from}|${to}|${o.body}`).digest('hex').slice(0, 32)}`;
  try { await msgRef(id).create({ merchantId: uid, channel, dir: 'in', provider, from, to, peer: from, body: o.body.slice(0, 4000), ...(o.media?.length ? { media: o.media.slice(0, 10) } : {}), status: 'received', providerId: o.providerId, chargeUnits: 0, createdAtMs: Date.now() }); } catch { return false; }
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
        const sub = m.account ? await waAccount(m.merchantId, m.account) : undefined;
        const hit = ((await twilio(c, sub).recent(wa + m.to)).messages ?? []).find((x: any) => x.from === wa + m.from && x.body === m.body && Math.abs(Date.parse(x.date_created) - m.createdAtMs) < 10 * 60_000);
        if (hit) { await finish(d.id, d.ref, true, { providerId: hit.sid, status: STATUS[hit.status] ?? 'sent' }); await db.doc(`comms_refs/twilio_${hit.sid}`).set({ message: d.id }); done++; continue; }
        if (Date.now() - m.createdAtMs > 3600_000) { await finish(d.id, d.ref, false, { status: 'failed', error: 'not_sent' }); done++; }
      } else if (Date.now() - m.createdAtMs > 24 * 3600_000) { await finish(d.id, d.ref, false, { status: 'failed', error: 'not_confirmed' }); done++; }
    } catch (e) { warn('comms.sweep_failed', { id: d.id, message: (e as Error).message }); }
  }
  return done;
}
