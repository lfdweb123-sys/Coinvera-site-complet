import { fail, HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { clicksendReady, commsConfig, twilioReady } from '@/lib/comms/config';
import { twilio } from '@/lib/comms/providers';
import { sellUnits } from '@/lib/comms/pricing';
import { smsRate } from '@/lib/comms/sms';
/** Tarifs du moment pour un pays : prix réels du fournisseur, marge comprise. */
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('cmrates_' + u.uid, 30, 60);
    const country = (new URL(req.url).searchParams.get('country') ?? '').toUpperCase(); if (!/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'invalid_request');
    const c = await commsConfig(); if (!twilioReady(c) && !clicksendReady(c)) throw new HttpError(503, 'sms_unavailable');
    const rule = c.countryRules?.[country], margin = rule?.marginBps ?? c.marginBps;
    let sms: number | null = null, numbers: { type: string; monthlyUnits: number }[] = [];
    if (twilioReady(c) && !rule?.off) {
      sms = await smsRate(c, country).then(x => sellUnits(x, margin, c.minMarginUsd)).catch(() => null);
      const p = await twilio(c).numberPricing(country).catch(() => null);
      if (String(p?.price_unit ?? '').toUpperCase() === 'USD') numbers = (p.phone_number_prices ?? []).flatMap((x: any) => { const v = Number(x.current_price); return v > 0 ? [{ type: String(x.number_type).replace(' ', ''), monthlyUnits: sellUnits(Math.ceil(v * 1e6), c.numberMarginBps, 0.1) }] : []; });
    }
    const wa = (v: number) => (v > 0 ? sellUnits(Math.round(v * 1e6), margin, c.minMarginUsd) : null);
    return Response.json({ sms, numbers, mms: wa(c.mmsUsd), whatsapp: wa(c.waSessionUsd), whatsappTemplate: wa(c.waTemplateUsd), closed: !!rule?.off });
  } catch (e) { return fail(e); }
}
