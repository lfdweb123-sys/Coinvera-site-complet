import { z } from 'zod';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { enc } from '@/lib/apikey';
import { audit } from '@/lib/audit';
import { SITE } from '@/lib/site';
import { clicksendReady, commsConfig, commsRef, hookKey, twilioReady } from '@/lib/comms/config';
import { clicksend, twilio } from '@/lib/comms/providers';
import { cleanPhone, E164 } from '@/lib/comms/pricing';
export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await commsConfig();
    const [nums, msgs, events] = await Promise.all([db.collection('comms_numbers').get(), db.collection('comms_messages').get(), db.collection('comms_events').orderBy('createdAtMs', 'desc').limit(100).get()]);
    const balances: Record<string, string> = {};
    if (twilioReady(c)) try { const b = await twilio(c).balance(); balances.twilio = `${b.balance} ${b.currency}`; } catch (e) { balances.twilio = 'connexion refusée : ' + (e as Error).message; }
    if (clicksendReady(c)) try { balances.clicksend = String((await clicksend(c).account()).data?.balance) + ' USD'; } catch (e) { balances.clicksend = 'connexion refusée : ' + (e as Error).message; }
    const all = msgs.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    const { twilioTokenEnc, clicksendKeyEnc, hookKey: _h, ...settings } = c;
    return Response.json({ settings, hasTwilioToken: !!twilioTokenEnc, hasClicksendKey: !!clicksendKeyEnc, balances,
      stats: { numbers: nums.docs.filter(d => d.data().status === 'active').length, sent: all.filter(m => m.dir === 'out').length, received: all.filter(m => m.dir === 'in').length, failed: all.filter(m => m.status === 'failed').length,
        margin: all.filter(m => m.money === 'charged').reduce((a, m) => a + (m.chargeUnits - m.costUnits), 0) },
      byProvider: group(all.filter(m => m.dir === 'out'), m => m.provider), byCountry: group(all.filter(m => m.dir === 'out'), m => m.country || '?'),
      events: events.docs.map(d => ({ id: d.id, ...d.data() })),
      numbers: nums.docs.map(d => { const n = d.data(); return { id: d.id, number: n.number, provider: n.provider, merchantId: n.merchantId, status: n.status, whatsapp: !!n.whatsapp }; }),
      messages: all.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 100).map(m => ({ id: m.id, merchantId: m.merchantId, provider: m.provider, channel: m.channel, dir: m.dir, from: m.from, to: m.to, status: m.status, error: m.error ?? '', createdAtMs: m.createdAtMs })) });
  } catch (e) { return fail(e); }
}
/** Totaux par fournisseur ou par pays : envois, échecs, encaissé et marge. */
function group(rows: any[], key: (m: any) => string) {
  const out: Record<string, { sent: number; failed: number; revenue: number; margin: number }> = {};
  for (const m of rows) { const g = (out[key(m)] ??= { sent: 0, failed: 0, revenue: 0, margin: 0 }); g.sent++; if (['failed', 'undelivered'].includes(m.status)) g.failed++; if (m.money === 'charged') { g.revenue += m.chargeUnits; g.margin += m.chargeUnits - m.costUnits; } }
  return out;
}
const Body = z.object({ twilioOn: z.boolean(), twilioSid: z.string().regex(/^(AC[0-9a-fA-F]{32})?$/), twilioToken: z.string().max(100), defaultSender: z.string().max(20), clicksendOn: z.boolean(), clicksendUser: z.string().max(120), clicksendKey: z.string().max(100), clicksendAuthorized: z.boolean(),
  marginBps: z.number().int().min(100).max(30000), minMarginUsd: z.number().min(0).max(10), numberMarginBps: z.number().int().min(100).max(30000), waSessionUsd: z.number().min(0).max(5), waTemplateUsd: z.number().min(0).max(5), graceDays: z.number().int().min(1).max(30), complianceEmail: z.union([z.literal(''), z.string().email().max(120)]),
  mmsUsd: z.number().min(0).max(5), waAppId: z.string().regex(/^\d{0,30}$/), waConfigId: z.string().regex(/^\d{0,30}$/), waSolutionId: z.string().regex(/^[\w-]{0,40}$/),
  countryRules: z.record(z.string().regex(/^[A-Z]{2}$/), z.object({ marginBps: z.number().int().min(100).max(30000).optional(), provider: z.enum(['', 'twilio', 'clicksend']).optional(), off: z.boolean().optional() })) }).partial();
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { twilioToken, clicksendKey, ...b } = Body.parse(await req.json()); const c = await commsConfig();
    if (b.clicksendOn && !(b.clicksendAuthorized ?? c.clicksendAuthorized)) throw new HttpError(400, 'authorization_required');
    await commsRef().set({ ...b, ...(twilioToken ? { twilioTokenEnc: enc(twilioToken.trim()) } : {}), ...(clicksendKey ? { clicksendKeyEnc: enc(clicksendKey.trim()) } : {}) }, { merge: true });
    if (b.countryRules) await commsRef().update({ countryRules: b.countryRules });   // remplacement complet : une règle retirée disparaît
    await audit(u.uid, 'comms.settings', { fields: Object.keys(b) });
    // Branchement automatique des notifications : rien à déclarer à la main chez les fournisseurs.
    const next = await commsConfig(); let hooks = '';
    if (clicksendReady(next)) try {
      const cs = clicksend(next), base = `${SITE}/api/webhooks/clicksend/${await hookKey()}`;
      const has = async (p: Promise<any>, url: string) => ((await p).data?.data ?? []).some((r: any) => r.action_address === url);
      if (!(await has(cs.receiptRules(), base + '/receipts'))) await cs.receiptRule(base + '/receipts');
    } catch (e) { hooks = 'Notifications ClickSend non branchées : ' + (e as Error).message; }
    return Response.json({ ok: true, warning: hooks });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
/** Attribue à un utilisateur un expéditeur WhatsApp déjà approuvé chez le fournisseur (l'approbation par Meta se fait dans sa console). */
export async function POST(req: Request) {
  try { const u = await requireAdmin(req); const b = z.object({ email: z.string().email(), number: z.string().max(24) }).parse(await req.json());
    const number = cleanPhone(b.number); if (!E164.test(number)) throw new HttpError(400, 'invalid_phone');
    const m = (await db.collection('merchants').where('email', '==', b.email.toLowerCase()).limit(1).get()).docs[0]; if (!m) throw new HttpError(404, 'not_found');
    const taken = (await db.collection('comms_numbers').where('number', '==', number).get()).docs.filter(d => !['released', 'failed'].includes(d.data().status));
    if (taken.some(d => d.data().merchantId !== m.id)) throw new HttpError(409, 'number_unavailable');
    const c = await commsConfig(); if (!twilioReady(c)) throw new HttpError(503, 'whatsapp_unavailable');
    if (taken.length) await taken[0].ref.set({ whatsapp: true }, { merge: true });
    else { const sid = String((await twilio(c).owned(number)).incoming_phone_numbers?.[0]?.sid ?? '');
      await db.collection('comms_numbers').add({ merchantId: m.id, provider: 'twilio', number, sid, country: '', type: 'whatsapp', status: 'active', whatsapp: true, adminAssigned: true, inbound: true, sms: false, createdAtMs: Date.now() }); }
    await audit(u.uid, 'comms.whatsapp_sender', { merchantId: m.id });
    return Response.json({ ok: true, inboundUrl: `${SITE}/api/webhooks/twilio/inbound` });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
