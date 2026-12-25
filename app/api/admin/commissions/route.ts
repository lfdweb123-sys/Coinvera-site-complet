import { Timestamp } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase-admin';
import { fail, HttpError, requireAdmin } from '@/lib/auth';
import { caisseCommissionEvent, commissionInRange, ledgerCommissionEvent, type CommissionEvent } from '@/lib/commissions';

const PAGE = 1000, DISPLAY_LIMIT = 250;
const parseDay = (value: string | null, end = false) => {
  if (value == null || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, 'invalid_date');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new HttpError(400, 'invalid_date');
  if (end) date.setUTCDate(date.getUTCDate() + 1);
  return date;
};
async function allDocs(query: FirebaseFirestore.Query) {
  const docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  while (true) {
    const page = await (cursor ? query.startAfter(cursor) : query).limit(PAGE).get();
    docs.push(...page.docs);
    if (page.size < PAGE) return docs;
    cursor = page.docs[page.docs.length - 1];
  }
}
const csv = (events: CommissionEvent[]) => {
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  return '\uFEFF' + [
    ['date_utc', 'source', 'detail', 'type', 'montant', 'devise', 'marchand_id', 'reference'].map(escape).join(','),
    ...events.map(x => [x.date, x.sourceLabel, x.description, x.kind, x.amount, x.currency, x.merchantId, x.reference].map(escape).join(',')),
  ].join('\r\n');
};

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const params = new URL(req.url).searchParams;
    const from = parseDay(params.get('from')), to = parseDay(params.get('to'), true), source = params.get('source') ?? 'all';
    const allowed = new Set(['all', 'payments', 'withdrawals', 'cards', 'esim', 'numbers', 'sms', 'messaging', 'services', 'caisse', 'subscriptions', 'other']);
    if (!allowed.has(source)) throw new HttpError(400, 'invalid_source');
    if (from && to && from >= to) throw new HttpError(400, 'invalid_date_range');

    let ledgerQuery: FirebaseFirestore.Query = db.collection('ledger_entries').orderBy('createdAt', 'desc');
    if (from) ledgerQuery = ledgerQuery.where('createdAt', '>=', Timestamp.fromDate(from));
    if (to) ledgerQuery = ledgerQuery.where('createdAt', '<', Timestamp.fromDate(to));
    let caisseQuery: FirebaseFirestore.Query = db.collection('caisse_pays').orderBy('paidAt', 'desc');
    if (from) caisseQuery = caisseQuery.where('paidAt', '>=', from.getTime());
    if (to) caisseQuery = caisseQuery.where('paidAt', '<', to.getTime());
    const [ledger, caisse] = await Promise.all([allDocs(ledgerQuery), allDocs(caisseQuery)]);
    const events = [
      ...ledger.map(d => ledgerCommissionEvent(d.id, d.data())).filter((x): x is CommissionEvent => !!x),
      ...caisse.map(d => caisseCommissionEvent(d.id, d.data())).filter((x): x is CommissionEvent => !!x),
    ].filter(x => commissionInRange(x, from, to) && (source === 'all' || x.source === source)).sort((a, b) => b.date.localeCompare(a.date));

    if (params.get('format') === 'csv') return new Response(csv(events), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="commissions-coinvera.csv"', 'Cache-Control': 'no-store' },
    });

    const bySource: Record<string, { count: number; netUsd: number }> = {};
    const grossCaisse: Record<string, number> = {}, grossSubscriptions: Record<string, number> = {};
    for (const event of events) {
      if (event.kind === 'net' && event.currency === 'USD') {
        const total = bySource[event.source] ??= { count: 0, netUsd: 0 };
        total.count++; total.netUsd += event.amount;
      } else {
        const totals = event.kind === 'gross_fee' ? grossCaisse : grossSubscriptions;
        totals[event.currency] = (totals[event.currency] ?? 0) + event.amount;
      }
    }
    return Response.json({
      count: events.length, truncated: events.length > DISPLAY_LIMIT, items: events.slice(0, DISPLAY_LIMIT),
      summary: {
        netUsd: events.filter(x => x.kind === 'net' && x.currency === 'USD').reduce((n, x) => n + x.amount, 0),
        bySource, grossCaisse, grossSubscriptions,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return fail(e); }
}
