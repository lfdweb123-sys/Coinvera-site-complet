import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { centsToUsd } from '@/lib/scarab/pricing';
import { bankCommission, bankSettings, BANK_FLOOR_BPS, creditDeposit, ignoreDeposit, pollBankDeposits } from '@/lib/bank/incoming';
import { controlReport } from '@/lib/scarab/control';
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    if (new URL(req.url).searchParams.get('controle')) return Response.json(await controlReport());
    const s = await bankSettings();
    const docs = (await db.collection('bank_deposits').where('status', '==', 'pending').get()).docs;
    return Response.json({ settings: s, floorBps: BANK_FLOOR_BPS, pending: docs.map(d => { const x = d.data(), fee = bankCommission(x.grossMinor, s); return { id: d.id, merchantId: x.merchantId, amount: centsToUsd(x.grossMinor), fee: centsToUsd(fee), net: centsToUsd(x.grossMinor - fee), source: `${(x.sourceAmountMinor / 100).toFixed(2)} ${x.sourceCurrency}`, at: x.occurredAtMs }; }).sort((a, b) => b.at - a.at) });
  } catch (e) { return fail(e); }
}
const Settings = z.object({ auto: z.boolean(), flat: z.number().min(0).max(100), bps: z.number().int().min(BANK_FLOOR_BPS).max(3000) });
export async function PUT(req: Request) {
  try { const a = await requireAdmin(req); const b = Settings.parse(await req.json()); const before = await bankSettings();
    // Le crédit automatique ne vaut que pour les virements arrivés après son activation.
    await db.doc('bank_settings/config').set({ ...b, autoSince: b.auto ? (before.auto ? before.autoSince : Date.now()) : 0 }, { merge: true }); await audit(a.uid, 'bank.settings', { before, after: b }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
const Act = z.discriminatedUnion('action', [z.object({ action: z.literal('poll') }), z.object({ action: z.enum(['credit', 'ignore']), id: z.string().regex(/^[0-9A-Za-z_-]{4,64}$/) })]);
export async function POST(req: Request) {
  try { const a = await requireAdmin(req); const b = Act.parse(await req.json());
    if (b.action === 'poll') return Response.json({ found: await pollBankDeposits(100) });
    await (b.action === 'credit' ? creditDeposit(b.id) : ignoreDeposit(b.id)); await audit(a.uid, `bank.deposit_${b.action}`, { id: b.id }); return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
