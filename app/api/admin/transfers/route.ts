import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { sp, SpError } from '@/lib/scarab/client';
import { wallet } from '@/lib/scarab/catalog';
import { centsToUsd } from '@/lib/scarab/pricing';
import { transferSettings, FLOOR_BPS } from '@/lib/scarab/transfer-settings';
import { finalize, forgetMethods, transferView } from '@/lib/scarab/transfers';
export async function GET(req: Request) {
  try {
    await requireAdmin(req); let w: any = null, profile: any = null, limits: any = null, methods = 0, blocked = 0, error: string | null = null;
    const read = async (path: string) => { try { return (await sp('GET', path)).data; } catch (e) { error = e instanceof SpError && e.status === 403 ? 'La clé n’a pas les droits de transfert (payouts.read et payouts.write) ou n’est pas une clé de production.' : 'Le prestataire ne répond pas ou refuse la demande.'; return null; } };
    try { const x = await wallet(true); w = { mode: x.mode, available: centsToUsd(x.availableMinor) }; } catch { error = 'Portefeuille illisible : vérifiez la clé.'; }
    const list = await read('/payouts/methods'); if (Array.isArray(list)) { methods = list.length; blocked = list.filter(m => m.sender_requirement !== 'none' && (m.sender_missing ?? []).length).length; }
    profile = await read('/payouts/sender-profile'); limits = await read('/payouts/limits');
    const docs = (await db.collection('transfers').where('status', 'in', ['reserved', 'processing', 'review']).get()).docs;
    return Response.json({ settings: await transferSettings(), floorBps: FLOOR_BPS, wallet: w, methods, blocked, profile, limits, error,
      open: docs.map(d => { const t = d.data(); return { ...transferView(d.id, t), status: t.status, merchantId: t.merchantId, reason: t.reviewReason ?? null }; }) });
  } catch (e) { return fail(e); }
}
const Settings = z.object({ enabled: z.boolean(), flat: z.number().min(0).max(100), bps: z.number().int().min(FLOOR_BPS).max(3000) }).partial();
const text = z.string().trim().max(200);
const Party = z.object({ account_name: text, country: text, state: text, city: text, address: text, post_code: text });
const Act = z.discriminatedUnion('action', [
  z.object({ action: z.literal('profile'), company: Party.extend({ registration_number: text }).partial().optional(), representative: Party.extend({ date_of_birth: text, country_of_birth: text, id_type: z.enum(['passport', 'national_id', 'driving_license', 'resident_card', 'other']), id_number: text, id_country: text }).partial().optional() }),
  z.object({ action: z.literal('limits'), per_transfer: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/).nullable(), daily: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/).nullable() }),
  z.object({ action: z.literal('resolve'), id: z.string().regex(/^tr_[0-9a-f]{40}$/), decision: z.enum(['confirm', 'refund']) }),
]);
export async function PUT(req: Request) {
  try { const a = await requireAdmin(req); const b = Settings.parse(await req.json()); const before = await transferSettings();
    await db.doc('transfer_settings/config').set(b, { merge: true }); await audit(a.uid, 'transfer.settings', { before, after: b }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
export async function POST(req: Request) {
  try {
    const a = await requireAdmin(req); const b = Act.parse(await req.json());
    if (b.action === 'resolve') {
      const t = (await db.doc(`transfers/${b.id}`).get()).data(); if (!t || t.status !== 'review') throw new HttpError(409, 'scarab_wrong_state');
      await finalize(b.id, b.decision === 'confirm', b.decision === 'refund' ? { error: 'manual_refund' } : {}); await audit(a.uid, 'transfer.resolve', { id: b.id, decision: b.decision }); return Response.json({ ok: true });
    }
    const { action, ...body } = b;
    if (action === 'profile') {
      // Champs vides ignorés : on ne remplace jamais une valeur enregistrée par du vide.
      const full = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, Object.fromEntries(Object.entries(v ?? {}).filter(([, x]) => x))]).filter(([, v]) => Object.keys(v as object).length));
      if (!Object.keys(full).length) throw new HttpError(400, 'invalid_request');
      try { await sp('PUT', '/payouts/sender-profile', { body: full }); } catch (e) { if (e instanceof SpError && e.status === 422) return Response.json({ error: 'validation_error', fields: Object.keys(e.fields) }, { status: 422 }); throw e; }
      forgetMethods(); await audit(a.uid, 'transfer.sender_profile', { parts: Object.keys(full) }); return Response.json({ ok: true });
    }
    await sp('PUT', '/payouts/limits', { body }); await audit(a.uid, 'transfer.limits', body); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
