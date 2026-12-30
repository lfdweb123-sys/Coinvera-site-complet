import { z } from 'zod';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { enc } from '@/lib/apikey';
import { audit, merchantLabel } from '@/lib/audit';
import { budpayReady, offKey, reloadlyReady, tvConfig, tvRef } from '@/lib/tv/config';
import { gifts, operators } from '@/lib/tv/catalog';
import { giftcards, _resetTokens } from '@/lib/tv/providers';
import { adminAction, OPEN } from '@/lib/tv/orders';
export async function GET(req: Request) {
  try { await requireAdmin(req); const q = new URL(req.url).searchParams, c = await tvConfig();
    const country = q.get('country') ?? '';
    if (/^[A-Z]{2}$/.test(country)) {
      const [o, g] = await Promise.allSettled([operators(c, country, true), gifts(c, country, true)]);
      return Response.json({ operators: o.status === 'fulfilled' ? o.value : [], gifts: g.status === 'fulfilled' ? g.value.map(x => ({ id: x.id, name: x.name, off: x.off })) : [], error: [o, g].some(x => x.status === 'rejected') ? 'Une partie du catalogue n’a pas pu être lue.' : '' });
    }
    const all = (await db.collection('tv_orders').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const status = q.get('status') ?? '', find = (q.get('q') ?? '').toLowerCase();
    const rows = all.filter(o => (!status || (status === 'open' ? OPEN.includes(o.status) : o.status === status)) && (!find || `${o.id} ${o.title} ${o.merchantId} ${o.country} ${o.provider} ${o.subscriberMasked}`.toLowerCase().includes(find))).slice(0, 100);
    const paid = all.filter(o => o.money === 'charged'), sum = (k: string) => paid.reduce((a, o) => a + (o[k] ?? 0), 0);
    const balances: Record<string, string> = {};
    if (reloadlyReady(c)) try { const b: any = await giftcards(c).balance(); balances.reloadly = `${b.balance} ${b.currencyCode ?? ''}`.trim(); } catch { balances.reloadly = 'connexion refusée ou indisponible'; }
    const names = new Map<string, string>(); for (const uid of new Set(rows.map(o => o.merchantId as string))) names.set(uid, await merchantLabel(uid));
    const { reloadlySecretEnc, budpaySecretEnc, ...settings } = c;
    return Response.json({ settings, hasReloadlySecret: !!reloadlySecretEnc, hasBudpaySecret: !!budpaySecretEnc, ready: { reloadly: reloadlyReady(c), budpay: budpayReady(c) }, balances,
      stats: { count: all.length, successful: all.filter(o => o.status === 'successful').length, open: all.filter(o => OPEN.includes(o.status)).length, failed: all.filter(o => o.status === 'failed').length, refunded: all.filter(o => o.status === 'refunded').length, volume: sum('priceUnits'), revenue: sum('priceUnits') - sum('costUnits'), providerFees: sum('providerFeeUnits') },
      errors: all.filter(o => o.error).slice(0, 30).map(o => ({ id: o.id, provider: o.provider, error: o.error, createdAtMs: o.createdAtMs })),
      orders: rows.map(o => ({ id: o.id, user: names.get(o.merchantId), provider: o.provider, title: o.title, bouquet: o.bouquet, country: o.country, subscriber: o.subscriberMasked, localAmount: o.localAmount, localCurrency: o.localCurrency, costUnits: o.costUnits, feeUnits: o.feeUnits, priceUnits: o.priceUnits, status: o.status, money: o.money, createdAtMs: o.createdAtMs })) });
  } catch (e) { return fail(e); }
}
const Body = z.object({ reloadlyOn: z.boolean(), reloadlyId: z.string().max(100), reloadlySecret: z.string().max(200), budpayOn: z.boolean(), budpaySecret: z.string().max(200), budpayPublic: z.string().max(200), marginBps: z.number().int().min(100).max(30000), minMarginUsd: z.number().min(0).max(50) }).partial();
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const { reloadlySecret, budpaySecret, ...b } = Body.parse(await req.json());
    await tvRef().set({ ...b, ...(b.reloadlyId !== undefined ? { reloadlyId: b.reloadlyId.trim() } : {}), ...(b.budpayPublic !== undefined ? { budpayPublic: b.budpayPublic.trim() } : {}), ...(reloadlySecret ? { reloadlySecretEnc: enc(reloadlySecret.trim()) } : {}), ...(budpaySecret ? { budpaySecretEnc: enc(budpaySecret.trim()) } : {}) }, { merge: true });
    _resetTokens(); await audit(u.uid, 'tv.settings', { fields: Object.keys(b) });
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
const Act = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['check', 'confirm', 'refund']), id: z.string().max(200) }),
  z.object({ action: z.literal('toggle'), source: z.enum(['g', 'r', 'b', '*']), id: z.string().max(40), country: z.string().regex(/^[A-Z]{2}$/), off: z.boolean() }),
]);
export async function POST(req: Request) {
  try { const u = await requireAdmin(req); const b = Act.parse(await req.json());
    if (b.action === 'toggle') {
      const c = await tvConfig(), key = offKey(b.source, b.id, b.country), off = c.off.filter(x => x !== key); if (b.off) off.push(key);
      if (off.length > 2000) throw new HttpError(400, 'invalid_request');
      await tvRef().set({ off }, { merge: true });
    } else await adminAction(b.id, b.action);
    await audit(u.uid, 'tv.' + b.action, b);
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
