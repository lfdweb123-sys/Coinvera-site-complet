import { z } from 'zod';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { audit } from '@/lib/audit';
const Body = z.object({ withdrawalMode: z.enum(['manual', 'auto']), platformFeeBps: z.number().int().min(0).max(2000), processingFeeBps: z.number().int().min(0).max(2000), scarabpayPlatformFeeBps: z.number().int().min(0).max(2000).default(100), apiActivationUsd: z.number().min(0),
  minWithdrawalUsd: z.number().min(0), maxWithdrawalUsd: z.number().min(1), withdrawalFeeTRX: z.number().min(0), withdrawalFeeETH: z.number().min(0), withdrawalFeeBSC: z.number().min(0), freeTrials: z.number().int().min(0).max(20), maxLicenseActivations: z.number().int().min(1).max(100), pluginVersion: z.string().max(20), numbersEnabled: z.number().int().min(0).max(1), numbersPriceXof: z.number().int().min(1).max(10_000_000), numbersMaxCost: z.number().min(0).max(100_000),
  whatsappCartTemplate: z.string().max(60), whatsappStatusTemplate: z.string().max(60), whatsappCodTemplate: z.string().max(60), whatsappCaissePayTemplate: z.string().max(60), whatsappInstallmentTemplate: z.string().max(60), whatsappAccountTemplate: z.string().max(60), whatsappLang: z.string().max(10),
  whatsappRateCartUsd: z.number().min(0).max(5), whatsappRateStatusUsd: z.number().min(0).max(5) }).partial();
export async function GET(req: Request) { try { await requireAdmin(req); return Response.json(await getSettings()); } catch (e) { return fail(e); } }
export async function PUT(req: Request) {
  try { const a = await requireAdmin(req); const b = Body.parse(await req.json()); const before = await getSettings();
    await db.doc('admin_settings/pricing').set(b, { merge: true });
    await audit(a.uid, 'pricing.update', { before, after: b });             // toute modification est historisee
    return Response.json({ ok: true });
  } catch (e) { return e instanceof z.ZodError ? Response.json({ error: 'invalid_request' }, { status: 400 }) : fail(e); }
}
