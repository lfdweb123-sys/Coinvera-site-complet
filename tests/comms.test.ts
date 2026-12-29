import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// SMS et WhatsApp : prix, débit unique, remboursement sur refus certain, jamais sur réponse perdue, réception signée. Aucun appel réel aux fournisseurs.
const { store, bal, tw, cfg } = vi.hoisted(() => ({ store: {} as Record<string, any>, bal: {} as Record<string, number>, tw: { sent: [] as any[], send: async (): Promise<any> => ({ sid: 'SM1', status: 'queued' }) },
  cfg: { countryRules: {} as Record<string, any>, mmsUsd: 0.02, messagingServiceSid: 'MG1', twilioOn: true, twilioSid: 'AC', twilioTokenEnc: 'tok', defaultSender: '+15550000000', clicksendOn: false, clicksendAuthorized: false, marginBps: 3000, minMarginUsd: 0.01, numberMarginBps: 3000, waSessionUsd: 0.01, waTemplateUsd: 0, graceDays: 7, hookKey: 'k' } }));
vi.mock('@/lib/firebase-admin', () => {
  const doc = (p: string): any => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] && { ...store[p] } }), set: async (v: any, o?: any) => { store[p] = o?.merge ? { ...store[p], ...v } : v; }, create: async (v: any) => { if (p in store) throw new Error('exists'); store[p] = v; } });
  const col = (name: string) => ({ where: (k: string, _o: string, v: any) => ({ get: async () => ({ docs: Object.keys(store).filter(p => p.startsWith(name + '/') && store[p][k] === v).map(p => ({ id: p.split('/')[1], data: () => store[p] })) }) }) });
  return { db: { doc, collection: col, runTransaction: async (f: any) => f({ get: (r: any) => r.get(), create: (r: any, v: any) => { store[r.path] = v; }, update: (r: any, v: any) => { store[r.path] = { ...store[r.path], ...v }; } }) } };
});
const entries: string[] = [];
vi.mock('@/lib/ledger', () => ({ readBal: async () => ({ ...bal }), writeBal: (_t: any, _u: string, b: any) => Object.assign(bal, b), postEntry: (_t: any, id: string, _u: string, _ty: string, lines: any[]) => { const sum = (d: string) => lines.filter(l => l.dir === d).reduce((s, l) => s + l.amount, 0); expect(sum('debit')).toBe(sum('credit')); entries.push(id); } }));
vi.mock('@/lib/audit', () => ({ notify: async () => {} }));
vi.mock('@/lib/webhooks', () => ({ notifyMerchant: async () => {} }));
vi.mock('@/lib/comms/config', () => ({ commsConfig: async () => cfg, commsRef: () => ({ set: async () => {} }), twilioReady: () => true, clicksendReady: () => false, secretOf: (v: string) => v, hookKey: async () => 'k' }));
vi.mock('@/lib/comms/providers', () => {
  class ProviderError extends Error { constructor(public status: number, public code: string, public detail = '') { super(code); } }
  class ProviderUnknown extends Error {}
  return { ProviderError, ProviderUnknown, clicksend: () => ({}), twilio: () => ({ lookup: async () => ({ country_code: 'BJ' }), smsPricing: async () => ({ price_unit: 'USD', outbound_sms_prices: [{ prices: [{ current_price: '0.05' }] }, { prices: [{ current_price: '0.10' }] }] }), send: async (f: any) => { tw.sent.push(f); return tw.send(); }, addToService: async () => ({}), cancel: async () => ({}), owned: async () => ({ incoming_phone_numbers: [{ sid: 'PN1' }] }) }) };
});
import { applyStatus, cancelMessage, receive, sendMessage } from '@/lib/comms/sms';
import { ProviderError } from '@/lib/comms/providers';
import { segments, sellUnits } from '@/lib/comms/pricing';
import { POST as twilioHook } from '@/app/api/webhooks/twilio/[kind]/route';
import { SITE } from '@/lib/site';
const ask = (requestId = 'r'.repeat(16)) => sendMessage('u1', 'sms', { to: '+229 97 00 00 00', body: 'Bonjour', requestId });
beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; entries.length = 0; tw.sent.length = 0; for (const k of Object.keys(bal)) delete bal[k]; bal.available = 1_000_000; tw.send = async () => ({ sid: 'SM1', status: 'queued' }); });
describe('prix', () => {
  it('compte les segments', () => { expect(segments('a'.repeat(160))).toBe(1); expect(segments('a'.repeat(161))).toBe(2); expect(segments('é'.repeat(160))).toBe(1); expect(segments('😀'.repeat(36))).toBe(2); });
  it('ne vend jamais sous le coût', () => { expect(sellUnits(100_000, 3000, 0.01)).toBe(130_000); expect(sellUnits(1_000, 3000, 0.01)).toBe(11_000); });
});
describe('envoi', () => {
  it('débite une seule fois, au prix le plus élevé du pays plus la marge', async () => {
    const r = await ask(); expect(r).toMatchObject({ status: 'queued', priceUnits: 130_000 }); await ask();
    expect(tw.sent).toHaveLength(1); expect(bal).toMatchObject({ available: 870_000, comms_reserved: 0, comms_spent: 130_000 });
  });
  it('refus certain du fournisseur : remboursé', async () => { tw.send = async () => { throw new ProviderError(400, '21211'); }; expect((await ask()).status).toBe('failed'); expect(bal).toMatchObject({ available: 1_000_000, comms_reserved: 0 }); });
  it('réponse perdue : montant gardé en réserve, rien renvoyé', async () => { tw.send = async () => { throw new Error('timeout'); }; expect((await ask()).status).toBe('review'); expect(bal).toMatchObject({ available: 870_000, comms_reserved: 130_000 }); await ask(); expect(tw.sent).toHaveLength(1); });
  it('solde insuffisant ou contact désinscrit : aucun envoi', async () => {
    bal.available = 1; await expect(ask()).rejects.toMatchObject({ code: 'insufficient_balance' });
    bal.available = 1_000_000; store['comms_contacts/u1_22997000000'] = { optOut: true }; await expect(ask('z'.repeat(16))).rejects.toMatchObject({ code: 'recipient_opted_out' }); expect(tw.sent).toHaveLength(0);
  });
  it('statut « échoué » : remboursé une seule fois', async () => {
    await ask(); await applyStatus('twilio', 'SM1', 'failed'); await applyStatus('twilio', 'SM1', 'failed');
    expect(bal).toMatchObject({ available: 1_000_000, comms_spent: 0 }); expect(entries.filter(e => e.startsWith('cm_refund'))).toHaveLength(1);
  });
  it('WhatsApp : expéditeur, accord et fenêtre de 24 h exigés', async () => {
    const wa = () => sendMessage('u1', 'whatsapp', { to: '+22997000000', body: 'Bonjour', from: '+15551112222', requestId: 'w'.repeat(16) });
    await expect(wa()).rejects.toMatchObject({ code: 'whatsapp_sender_required' });
    store['comms_numbers/n1'] = { merchantId: 'u1', number: '+15551112222', status: 'active', whatsapp: true };
    await expect(wa()).rejects.toMatchObject({ code: 'consent_required' });
    store['comms_contacts/u1_22997000000'] = { optIn: true }; await expect(wa()).rejects.toMatchObject({ code: 'window_closed' });
    store['comms_contacts/u1_22997000000'] = { optIn: true, lastInbound: { '15551112222': Date.now() } }; expect((await wa()).status).toBe('queued'); expect(tw.sent[0]).toMatchObject({ To: 'whatsapp:+22997000000' });
  });
});
describe('programmation, fichiers et règles par pays', () => {
  const at = () => Date.now() + 3600_000;
  const plan = (extra: object, requestId = 's'.repeat(16)) => sendMessage('u1', 'sms', { to: '+22997000000', body: 'Bonjour', requestId, ...extra });
  it('programme puis annule avec remboursement', async () => {
    const r = await plan({ sendAt: at() }); expect(tw.sent[0]).toMatchObject({ ScheduleType: 'fixed', MessagingServiceSid: 'MG1' });
    store[`comms_messages/${r.id}`].status = 'scheduled'; await cancelMessage('u1', r.id);
    expect(bal).toMatchObject({ available: 1_000_000, comms_spent: 0 }); expect(store[`comms_messages/${r.id}`].status).toBe('canceled');
    await expect(cancelMessage('u1', r.id)).rejects.toMatchObject({ code: 'not_cancellable' });
  });
  it('refuse une date trop proche', async () => { await expect(plan({ sendAt: Date.now() + 60_000 })).rejects.toMatchObject({ code: 'invalid_schedule' }); });
  it('joint un fichier au tarif MMS', async () => { expect((await plan({ mediaUrl: 'https://exemple.test/a.jpg' })).priceUnits).toBe(30_000); expect(tw.sent[0]).toMatchObject({ MediaUrl: 'https://exemple.test/a.jpg' }); });
  it('applique la règle du pays : marge propre ou envoi fermé', async () => {
    cfg.countryRules = { BJ: { marginBps: 10_000 } }; expect((await plan({})).priceUnits).toBe(200_000);
    cfg.countryRules = { BJ: { off: true } }; await expect(plan({}, 't'.repeat(16))).rejects.toMatchObject({ code: 'destination_unsupported' });
    cfg.countryRules = {};
  });
});
describe('réception', () => {
  it('rattache au propriétaire du numéro, une fois, et respecte STOP', async () => {
    store['comms_numbers/n1'] = { merchantId: 'u1', number: '+15551112222', status: 'active' };
    const m = { providerId: 'SMin', from: '+22997000000', to: '+15551112222', body: 'Stop' };
    expect(await receive('twilio', 'sms', m)).toBe(true); expect(await receive('twilio', 'sms', m)).toBe(false);
    expect(store['comms_contacts/u1_22997000000'].optOut).toBe(true); expect(await receive('twilio', 'sms', { ...m, providerId: 'x', to: '+19998887777' })).toBe(false);
  });
  it('refuse une notification mal signée et accepte la bonne signature', async () => {
    const form = 'MessageSid=SM9&MessageStatus=delivered', url = `${SITE}/api/webhooks/twilio/status`;
    const call = (sig: string) => twilioHook(new Request(url, { method: 'POST', headers: { 'x-twilio-signature': sig }, body: form }), { params: Promise.resolve({ kind: 'status' }) });
    expect((await call('faux')).status).toBe(403);
    expect((await call(crypto.createHmac('sha1', 'tok').update(url + 'MessageSidSM9MessageStatusdelivered').digest('base64'))).status).toBe(200);
  });
});
