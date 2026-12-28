import { gatewayStatus } from '@/lib/cryptoinfra-pay';
import { db } from '@/lib/firebase-admin';
import { fail, requireAdmin } from '@/lib/auth';
import { availableMethods } from '@/lib/collect';
import { getBalance, getProject } from '@/lib/scarabpay/client';
import { fromUnits as fu } from '@/lib/money';
const fromUnits = (n: number) => Number(fu(n));
// Suivi de l'ENCAISSEMENT ScarabPay (projet de paiement), séparé des cartes pro (/admin/carte-pro) et du prestataire d'encaissement historique : configuration, solde du projet,
// factures récentes (identifiant « inv_… ») et état. Lecture seule : tout est automatique (webhook signé + relecture planifiée), aucun geste manuel.
const has = (v?: string) => !!v?.trim();
export async function GET(req: Request) {
  try {
    await requireAdmin(req); const soft = <T,>(f: Promise<T>) => f.catch(() => null);
    const [project, balance, hook, cron, all] = await Promise.all([has(process.env.SCARABPAY_API_KEY) ? soft(getProject('live')) : null, has(process.env.SCARABPAY_API_KEY) ? soft(getBalance('live')) : null,
      db.doc('system/scarabpay_webhook').get().then(d => d.data() ?? null).catch(() => null), db.doc('system/cron_payments').get().then(d => d.data() ?? null).catch(() => null),
      db.collection('transactions').orderBy('createdAt', 'desc').limit(500).get()]);
    const ms = (v: any) => v?.toMillis ? v.toMillis() : typeof v === 'number' ? v : 0;
    const rows = all.docs.map(d => ({ id: d.id, ...d.data() } as any)).filter(r => typeof r.processorChargeId === 'string' && r.processorChargeId.startsWith('inv_') && r.mode === 'live');
    const stats = { total: rows.length, confirmed: 0, pending: 0, expired: 0, partial: 0, receivedUsd: 0, feesUsd: 0 };
    for (const r of rows) { if (r.status === 'confirmed') stats.confirmed++; else if (r.status === 'pending') stats.pending++; else stats.expired++; if (r.partial) stats.partial++; if (r.status === 'confirmed' && r.mode === 'live') { stats.receivedUsd += fromUnits(r.amount ?? 0); stats.feesUsd += fromUnits(r.fees?.total ?? 0); } }
    const items = rows.slice(0, 100).map(r => ({ id: r.id, merchantId: r.merchantId, invoice: r.processorChargeId, mode: r.mode, status: r.status, amount: fromUnits(r.amount ?? 0), expected: r.expectedAmount ? fromUnits(r.expectedAmount) : null, partial: !!r.partial, fees: r.fees ? fromUnits(r.fees.total ?? 0) : null, title: r.title ?? '', at: ms(r.createdAt) }));
    return Response.json({ config: { methods: await availableMethods('live', 10), gatewayError: (await gatewayStatus()).code, liveKey: has(process.env.SCARABPAY_API_KEY), webhookSecret: has(process.env.SCARABPAY_PAY_WEBHOOK_SECRET), webhookUrl: 'https://www.coinvera.me/api/webhooks/scarabpay' },
      project, balance, lastWebhook: hook, lastRead: cron?.lastRun ?? null, stats, items });
  } catch (e) { return fail(e); }
}
