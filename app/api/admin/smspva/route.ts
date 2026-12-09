import { z } from 'zod';
import { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js/min';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { adminRefund, assignOrder, nationalOf, sweep } from '@/lib/smspva/orders';
import { adminRefundRental } from '@/lib/smspva/rentals';
import { archiveRefunded } from '@/lib/smspva/history';
import * as act from '@/lib/smspva/activation';
import * as rent from '@/lib/smspva/rental';
import { smspvaEnabled } from '@/lib/smspva/api';
import { markupBps } from '@/lib/smspva/catalog';
// Tableau de bord exploitant : compte SMSPVA (solde, karma), commandes en cours chez SMSPVA (activation et location) et nos commandes par statut.
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const soft = <T,>(f: Promise<T>) => f.catch(() => null);
    const on = smspvaEnabled();
    const [user, providerOrders, rentals, all] = await Promise.all([on ? soft(act.getUserInfo()) : null, on ? soft(act.getOrders()) : null, on ? soft(rent.orders()) : null, db.collection('smspva_orders').limit(2000).get()]);
    const counts: Record<string, number> = {}; const rows = all.docs.map(d => ({ id: d.id, ...d.data() } as any));
    for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
    const ms = (v: any) => v?.toMillis ? v.toMillis() : typeof v === 'number' ? v : 0;
    const recent = rows.filter(r => !r.archived).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).slice(0, 50).map(r => ({ id: r.id, merchantId: r.merchantId, refunded: !!r.refunded, kind: r.kind, service: r.serviceName ?? r.service, country: r.country, status: r.status, error: r.error ?? null, providerError: r.providerError ?? null, chargeUsd: (r.chargeUnits ?? 0) / 1e6, providerPrice: r.providerPrice ?? null, requestedAt: r.requestedAt ?? 0 }));
    const ids = [...new Set(recent.map(r => r.merchantId))] as string[]; const emails: Record<string, string> = {};
    await Promise.all(ids.map(async i => { try { emails[i] = ((await db.doc(`merchants/${i}`).get()).data() as any)?.email ?? ''; } catch { emails[i] = ''; } }));
    for (const r of recent as any[]) r.email = emails[r.merchantId] ?? '';
    const rr = (await db.collection('smspva_rentals').limit(1000).get()).docs.map(d => ({ id: d.id, ...d.data() } as any)).filter(r => r.kind === 'rent' && !r.archived).sort((x, y) => (y.requestedAt ?? 0) - (x.requestedAt ?? 0)).slice(0, 30);
    const rentalRecent = rr.map(r => ({ id: r.id, merchantId: r.merchantId, refunded: !!r.refunded, service: r.serviceName ?? r.service, country: r.country, dtype: r.dtype, dcount: r.dcount, status: r.status, error: r.error ?? null, providerError: r.providerError ?? null, chargeUsd: (r.chargeUnits ?? 0) / 1e6, until: r.until ?? null, requestedAt: r.requestedAt ?? 0 }));
    const rids = [...new Set(rentalRecent.map(r => r.merchantId))] as string[]; const remails: Record<string, string> = {};
    await Promise.all(rids.map(async id => { try { remails[id] = (await db.doc(`merchants/${id}`).get()).data()?.email ?? ''; } catch { /* e-mail facultatif */ } }));
    for (const r of rentalRecent as any[]) r.email = remails[r.merchantId] ?? '';
    return Response.json({ configured: on, markupBps: markupBps(), account: user, providerOrders: providerOrders?.orders ?? null, rentals, counts, recent, rentalRecent });
  } catch (e) { return fail(e); }
}

// Actions de l'exploitant (aucune ligne de commande à lancer à la main) :
//   find   : retrouve chez SMSPVA la commande d'un numéro déjà acheté (méthode numberstatus) pour préremplir le formulaire ;
//   assign : rattache ce numéro (et son code) au compte d'un utilisateur, désigné par e-mail, numéro de compte (M-…) ou identifiant ;
//   refund : rembourse une commande restée bloquée ; sync : relit toutes les commandes ouvertes chez SMSPVA (codes, expirations, remboursements).
const Phone = z.string().regex(/^\+?[\d\s().-]{5,25}$/), Service = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const Act = z.discriminatedUnion('action', [
  z.object({ action: z.literal('find'), phone: Phone, service: Service }),
  z.object({ action: z.literal('assign'), target: z.string().trim().min(3).max(120), phone: Phone, service: Service, country: z.string().regex(/^[A-Za-z]{2}$/), providerId: z.number().int().positive().optional(), code: z.string().max(40).optional(), smsText: z.string().max(300).optional() }),
  z.object({ action: z.literal('clear_refunded'), merchantId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }),
  z.object({ action: z.literal('refund_rental'), id: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) }),
  z.object({ action: z.literal('refund'), id: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) }),
  z.object({ action: z.literal('sync') })]);
const isoOf = (dial: string) => { const d = dial.replace(/\D/g, ''); return (getCountries() as string[]).filter(c => { try { return String(getCountryCallingCode(c as CountryCode)) === d; } catch { return false; } }); };
async function findMerchant(target: string): Promise<{ id: string; email: string; fullName: string; merchantCode: string }> {
  const t = target.trim(); const q = async (f: string, v: string) => (await db.collection('merchants').where(f, '==', v).limit(2).get()).docs;
  let docs = /^M-[A-Za-z0-9]{6,}$/i.test(t) ? await q('merchantCode', t.toUpperCase()) : t.includes('@') ? await q('email', t.toLowerCase()) : [];
  if (!docs.length && /^[A-Za-z0-9]{20,40}$/.test(t)) { const d = await db.doc(`merchants/${t}`).get(); if (d.exists) docs = [d as any]; }
  if (docs.length !== 1) throw new HttpError(404, docs.length ? 'merchant_ambiguous' : 'merchant_not_found');
  const m = docs[0].data() as any; return { id: docs[0].id, email: m.email, fullName: m.fullName ?? '', merchantCode: m.merchantCode ?? '' };
}
export async function POST(req: Request) {
  try {
    const a = await requireAdmin(req); await rateLimit('adm_spv_' + a.uid, 60, 600); const b = Act.parse(await req.json());
    if (b.action === 'sync') return Response.json({ ok: true, ...(await sweep()) });
    if (b.action === 'clear_refunded') return Response.json({ archived: await archiveRefunded(b.merchantId, a.uid) });
    if (b.action === 'refund_rental') return Response.json({ ok: (await adminRefundRental(a.uid, b.id)).done });
    if (b.action === 'refund') return Response.json({ ok: await adminRefund(a.uid, b.id) });
    if (b.action === 'find') {
      const st = await act.getNumberStatus(nationalOf(b.phone).national, b.service).catch(() => null);
      return Response.json({ found: !!st?.orderId, providerId: st?.orderId ?? null, dial: st?.countryCode ?? null, countries: st?.countryCode ? isoOf(st.countryCode) : [] });
    }
    const m = await findMerchant(b.target);
    const r = await assignOrder(a.uid, { merchantId: m.id, phone: b.phone, service: b.service, country: b.country, providerId: b.providerId, code: b.code, smsText: b.smsText });
    return Response.json({ ok: true, merchant: m, ...r });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
