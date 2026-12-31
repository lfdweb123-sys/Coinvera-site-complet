export type CommissionEvent = {
  id: string;
  date: string;
  source: string;
  sourceLabel: string;
  description: string;
  kind: 'net' | 'gross_fee' | 'gross_revenue';
  amount: number;
  currency: string;
  merchantId: string;
  reference: string;
};

const LEDGER_TYPES: Record<string, [string, string]> = {
  payment_settled: ['payments', 'Paiement marchand'],
  withdrawal_completed: ['withdrawals', 'Frais de retrait'],
  card_done: ['cards', 'Marge carte standard'],
  card_fee: ['cards', 'Frais carte standard'],
  card_fee_refund: ['cards', 'Remboursement frais carte'],
  scarab_done: ['cards', 'Marge carte Pro'],
  esim_done: ['esim', 'Marge eSIM'],
  esim_refund: ['esim', 'Remboursement eSIM'],
  proxnum_done: ['numbers', 'Marge numéro virtuel'],
  proxnum_refund: ['numbers', 'Remboursement numéro virtuel'],
  numbers_settle: ['numbers', 'Marge numéro virtuel'],
  numbers_refund: ['numbers', 'Remboursement numéro virtuel'],
  smspva_settle: ['sms', 'Marge vérification SMS'],
  smspva_refund: ['sms', 'Remboursement vérification SMS'],
  translate_done: ['services', 'Appels traduits'],
  translate_plan: ['services', 'Forfaits de traduction'],
  formation_done: ['services', 'Frais de création d’entreprise'],
  formation_refund: ['services', 'Remboursement création d’entreprise'],
  subs_done: ['services', 'Marge VPN et IP'],
  subs_refund: ['services', 'Remboursement VPN et IP'],
  tv_done: ['services', 'Marge TV et cartes cadeaux'],
  tv_refund: ['services', 'Remboursement TV et cartes cadeaux'],
  whatsapp_message_billed: ['messaging', 'Message WhatsApp facturé'],
  purchase_activation: ['services', 'Activation API et extension'],
};

const asDate = (value: any): Date | null => {
  const date = value?.toDate instanceof Function ? value.toDate() : value instanceof Date ? value : typeof value === 'number' ? new Date(value) : typeof value === 'string' ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
};

export function ledgerCommissionEvent(id: string, entry: Record<string, any>): CommissionEvent | null {
  const date = asDate(entry.createdAt);
  if (!date) return null;
  const revenue = (Array.isArray(entry.lines) ? entry.lines : []).filter((line: any) => line?.account === 'platform:revenue')
    .reduce((sum: number, line: any) => sum + (line.dir === 'credit' ? 1 : line.dir === 'debit' ? -1 : 0) * (Number.isSafeInteger(line.amount) && line.amount >= 0 ? line.amount : 0), 0);
  if (!revenue) return null;
  const [source, description] = LEDGER_TYPES[entry.type] ?? ['other', String(entry.type ?? 'Revenu plateforme')];
  const refs = ['paymentId', 'orderId', 'rentalId', 'cardId', 'messageId', 'withdrawalId'];
  return {
    id: `ledger:${id}`, date: date.toISOString(), source, sourceLabel: description, description,
    kind: 'net', amount: revenue / 1_000_000, currency: 'USD', merchantId: String(entry.merchantId ?? ''),
    reference: String(refs.map(key => entry[key]).find(Boolean) ?? id),
  };
}

export function caisseCommissionEvent(id: string, payment: Record<string, any>): CommissionEvent | null {
  if (payment.status !== 'paid') return null;
  const date = asDate(payment.paidAt);
  if (!date) return null;
  const merchantId = String(payment.shopId ?? '');
  if (payment.kind === 'order') {
    const fee = Number(payment.amount) - Number(payment.credit);
    if (!Number.isFinite(fee) || fee <= 0) return null;
    return {
      id: `caisse:${id}`, date: date.toISOString(), source: 'caisse', sourceLabel: 'Caisse · frais bruts',
      description: 'Commande · écart entre le paiement et le montant marchand (frais prestataire inclus)',
      kind: 'gross_fee', amount: fee, currency: String(payment.cur ?? ''), merchantId,
      reference: String(payment.targetId ?? id),
    };
  }
  if (payment.kind === 'sub') {
    const amount = Number(payment.usd ?? payment.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return {
      id: `caisse:${id}`, date: date.toISOString(), source: 'subscriptions', sourceLabel: 'Caisse · abonnement brut',
      description: `Abonnement Caisse${payment.plan ? ` · formule ${payment.plan}` : ''} (coûts prestataire non déduits)`,
      kind: 'gross_revenue', amount, currency: payment.usd != null ? 'USD' : String(payment.cur ?? ''), merchantId,
      reference: String(payment.targetId ?? id),
    };
  }
  return null;
}

export function commissionInRange(event: CommissionEvent, from: Date | null, to: Date | null) {
  const at = Date.parse(event.date);
  return (!from || at >= from.getTime()) && (!to || at < to.getTime());
}
