// WhatsApp en libre-service : le client relie son compte Meta, nous créons son sous-compte et enregistrons son numéro comme expéditeur.
import { db } from '../firebase-admin';
import { HttpError } from '../auth';
import { enc } from '../apikey';
import { SITE } from '../site';
import { CommsConfig, commsConfig, twilioReady } from './config';
import { ProviderError, SubAccount, twilio } from './providers';
import { cleanPhone, E164 } from './pricing';
export const waRef = (uid: string) => db.doc(`comms_wa/${uid}`);
/** La connexion en libre-service exige que l'application Meta de la plateforme soit déclarée dans l'administration. */
export const signupReady = (c: CommsConfig) => twilioReady(c) && !!c.waAppId && !!c.waConfigId && !!c.waSolutionId;
export async function waAccount(uid: string, sid: string): Promise<SubAccount | undefined> {
  const d = (await waRef(uid).get()).data(); return d?.subSid === sid ? { sid, tokenEnc: d.subTokenEnc } : undefined;
}
export async function subBySid(sid: string): Promise<SubAccount | undefined> {
  if (!/^AC[0-9a-fA-F]{32}$/.test(sid)) return undefined;
  const d = (await db.collection('comms_wa').where('subSid', '==', sid).limit(1).get()).docs[0]?.data();
  return d ? { sid, tokenEnc: d.subTokenEnc } : undefined;
}
const senderState = (s: string) => (s.startsWith('ONLINE') ? 'online' : s === 'PENDING_VERIFICATION' ? 'code' : s === 'OFFLINE' ? 'offline' : 'pending');
const webhook = () => ({ callback_url: `${SITE}/api/webhooks/twilio/inbound`, callback_method: 'POST', status_callback_url: `${SITE}/api/webhooks/twilio/status`, status_callback_method: 'POST' });
export async function connectWhatsapp(uid: string, o: { wabaId: string; number: string; name: string }) {
  const c = await commsConfig(); if (!signupReady(c)) throw new HttpError(503, 'whatsapp_unavailable');
  const number = cleanPhone(o.number); if (!E164.test(number)) throw new HttpError(400, 'invalid_phone');
  if (!/^\d{5,30}$/.test(o.wabaId)) throw new HttpError(400, 'invalid_request');
  const same = (await db.collection('comms_numbers').where('number', '==', number).get()).docs.filter(d => !['released', 'failed'].includes(d.data().status));
  if (same.some(d => d.data().merchantId !== uid)) throw new HttpError(409, 'number_unavailable');
  if (same.some(d => d.data().senderSid)) return { ok: true };
  try {
    let acct = (await waRef(uid).get()).data();
    if (!acct) {
      const sub = await twilio(c).createSubaccount(`Coinvera ${uid}`.slice(0, 64));
      acct = { merchantId: uid, subSid: String(sub.sid), subTokenEnc: enc(String(sub.auth_token)), wabaId: '' };
      await waRef(uid).set(acct);
    }
    const t = twilio(c, { sid: acct.subSid, tokenEnc: acct.subTokenEnc });
    // Un sous-compte ne porte qu'un seul compte WhatsApp professionnel.
    if (acct.wabaId && acct.wabaId !== o.wabaId) throw new HttpError(409, 'whatsapp_account_mismatch');
    const sender = await t.createSender({ sender_id: `whatsapp:${number}`, configuration: acct.wabaId ? {} : { waba_id: o.wabaId }, webhook: webhook(), profile: { name: o.name.slice(0, 100) } });
    await waRef(uid).set({ wabaId: o.wabaId }, { merge: true });
    const data = { whatsapp: true, waAccount: acct.subSid, senderSid: String(sender.sid), waStatus: senderState(String(sender.status ?? '')) };
    if (same[0]) await same[0].ref.set(data, { merge: true });
    else await db.collection('comms_numbers').add({ merchantId: uid, provider: 'twilio', number, sid: '', country: '', type: 'whatsapp', status: 'active', adminAssigned: true, inbound: false, sms: false, createdAtMs: Date.now(), ...data });
  } catch (e) { if (e instanceof ProviderError) throw new HttpError(409, 'whatsapp_refused'); throw e; }
  return { ok: true };
}
async function mine(uid: string, id: string) {
  const ref = db.doc(`comms_numbers/${id}`), n = (await ref.get()).data();
  if (!n || n.merchantId !== uid || !n.senderSid) throw new HttpError(404, 'not_found');
  const sub = await waAccount(uid, n.waAccount); if (!sub) throw new HttpError(404, 'not_found');
  return { ref, n, t: twilio(await commsConfig(), sub) };
}
export async function verifyWhatsapp(uid: string, id: string, code: string) {
  if (!/^\d{4,10}$/.test(code)) throw new HttpError(400, 'invalid_request');
  const { n, t } = await mine(uid, id);
  try { await t.updateSender(n.senderSid, { configuration: { verification_code: code } }); } catch (e) { if (e instanceof ProviderError) throw new HttpError(409, 'code_invalid'); throw e; }
  return { ok: true };
}
export async function removeWhatsapp(uid: string, id: string) {
  const { ref, n, t } = await mine(uid, id);
  try { await t.deleteSender(n.senderSid); } catch (e) { if (!(e instanceof ProviderError && e.status === 404)) throw new HttpError(502, 'provider_unavailable'); }
  await ref.set({ whatsapp: false, senderSid: '', waAccount: '', waStatus: '', ...(n.type === 'whatsapp' ? { status: 'released' } : {}) }, { merge: true });
}
export async function listSenders(uid: string) {
  const s = await db.collection('comms_numbers').where('merchantId', '==', uid).get();
  return Promise.all(s.docs.filter(d => d.data().whatsapp && d.data().status === 'active').map(async d => {
    const n = d.data(); let state = n.waStatus || 'online';
    if (n.senderSid && state !== 'online') try { const { t } = await mine(uid, d.id); state = senderState(String((await t.sender(n.senderSid)).status ?? '')); await d.ref.set({ waStatus: state }, { merge: true }); } catch { /* relu la prochaine fois */ }
    return { id: d.id, number: n.number, state, removable: !!n.senderSid };
  }));
}
