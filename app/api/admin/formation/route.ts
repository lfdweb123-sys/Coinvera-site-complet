import { z } from 'zod';
import crypto from 'node:crypto';
import { fail, requireAdmin } from '@/lib/auth';
import { db } from '@/lib/firebase-admin';
import { audit, merchantLabel } from '@/lib/audit';
import { formationConfig, formationRef, priceEur } from '@/lib/formation/config';
import { FORMS, formId } from '@/lib/formation/forms';
import { readData } from '@/lib/formation/orders';
const bad = (e: unknown) => (e instanceof z.ZodError || e instanceof SyntaxError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e));
const eur = z.number().min(0).max(100_000);
const url = z.union([z.literal(''), z.string().url().max(500).startsWith('https://')]);
const Offer = z.object({ active: z.boolean(), officialEur: eur, providerEur: eur, coinveraEur: eur, delay: z.string().max(80) });
const Provider = z.object({ id: z.string().regex(/^[a-z0-9]{1,30}$/).optional(), name: z.string().min(2).max(80), forms: z.array(z.string().max(20)).max(20), costEur: eur, profileUrl: url, orderUrl: url, notes: z.string().max(500), active: z.boolean() });
export async function GET(req: Request) {
  try { await requireAdmin(req); const c = await formationConfig();
    const offers = FORMS.map(f => ({ id: f.id, label: `${f.countryName} · ${f.title}`, offer: c.offers[f.id] ?? { active: false, officialEur: 0, providerEur: 0, coinveraEur: 0, delay: '' }, totalEur: priceEur({ ...c, on: true }, f.id)?.totalEur ?? null }));
    const providers = (await db.collection('formation_providers').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const rows = (await db.collection('formation_orders').get()).docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const names = new Map<string, string>(); const paid = rows.filter(o => o.paidUnits);
    for (const uid of new Set(paid.slice(0, 100).map(o => o.merchantId as string))) names.set(uid, await merchantLabel(uid));
    return Response.json({ on: c.on, offers, providers,
      orders: paid.slice(0, 100).map(o => { const f = formId(o.formId)!; return { id: o.id, user: names.get(o.merchantId), title: `${f.countryName} · ${f.title}`, name: readData(o).company.name1 ?? '', status: o.status, totalEur: o.totalEur, createdAtMs: o.createdAtMs }; }),
      drafts: rows.length - paid.length });
  } catch (e) { return bad(e); }
}
export async function PUT(req: Request) {
  try { const u = await requireAdmin(req); const b = z.object({ on: z.boolean(), offers: z.record(z.string().max(20), Offer) }).parse(await req.json());
    const offers = Object.fromEntries(Object.entries(b.offers).filter(([k]) => FORMS.some(f => f.id === k)));
    await formationRef().set({ on: b.on, offers }, { merge: true });
    await audit(u.uid, 'formation.settings', { on: b.on });
    return Response.json({ ok: true });
  } catch (e) { return bad(e); }
}
export async function POST(req: Request) {
  try { const u = await requireAdmin(req); const { id, ...p } = Provider.parse(await req.json());
    const key = id ?? crypto.randomBytes(8).toString('hex');
    await db.doc(`formation_providers/${key}`).set(p, { merge: true });
    await audit(u.uid, 'formation.provider', { id: key, name: p.name });
    return Response.json({ id: key });
  } catch (e) { return bad(e); }
}
