import { fail, requireUser } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { clicksendReady, commsConfig, twilioReady } from '@/lib/comms/config';
export async function GET(req: Request) {
  try { const u = await requireUser(req); const c = await commsConfig();
    const s = await db.collection('comms_numbers').where('merchantId', '==', u.uid).get();
    const numbers = s.docs.map(d => { const n = d.data(); return { id: d.id, number: n.number, country: n.country, type: n.type, status: n.status, inbound: !!n.inbound, sms: !!n.sms, whatsapp: !!n.whatsapp, adminAssigned: !!n.adminAssigned, monthlyUnits: n.monthlyUnits ?? 0, autoRenew: !!n.autoRenew, nextAt: n.nextAt ?? null, createdAtMs: n.createdAtMs, canRelease: n.provider === 'twilio' }; }).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const sms = twilioReady(c) || clicksendReady(c);
    return Response.json({ sms, defaultSender: (twilioReady(c) && !!c.defaultSender) || clicksendReady(c), numbersEnabled: sms, whatsapp: twilioReady(c) && (c.waSessionUsd > 0 || c.waTemplateUsd > 0), numbers });
  } catch (e) { return fail(e); }
}
