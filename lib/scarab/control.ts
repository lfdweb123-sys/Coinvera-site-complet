import { db } from '../firebase-admin';
import { sp } from './client';
import { centsToUsd } from './pricing';
// Contrôle à la demande : ce que dit le prestataire comparé à ce que le site a enregistré. Lecture seule.
export async function controlReport() {
  const errors: string[] = []; const provider: any[] = [];
  try { let cursor: string | undefined; for (let page = 0; page < 10; page++) { const r = await sp('GET', '/cards', { query: { per_page: 100, cursor } }); provider.push(...((r.data as any[]) ?? [])); if (!r.meta?.has_more || !r.meta.next_cursor) break; cursor = r.meta.next_cursor; } }
  catch { errors.push('Liste des cartes illisible chez le prestataire.'); }
  const mine = new Map((await db.collection('scarab_cards').get()).docs.map(d => [d.id, d.data()]));
  const unknownCards = provider.filter(c => !mine.has(c.id)).map(c => ({ id: c.id, status: c.status, balance: centsToUsd(Number(c.balance_minor ?? 0)), name: String(c.name_on_card ?? '') }));
  const differentCards = provider.filter(c => mine.has(c.id) && mine.get(c.id)!.status !== c.status).map(c => ({ id: c.id, site: mine.get(c.id)!.status, provider: c.status, merchantId: mine.get(c.id)!.merchantId }));
  // Cartes fermées sans aucun remboursement reversé : on montre le remboursement signalé par le réseau, s'il y en a un.
  const closed = [...mine.entries()].filter(([, c]) => c.status === 'terminated' && !(c.refundedUnits > 0)).slice(0, 50); const missed: any[] = [];
  for (const [id, c] of closed) {
    try { const tx = ((await sp('GET', `/cards/${id}/transactions`, { query: { per_page: 50 } })).data as any[]) ?? [];
      const last = tx.find(t => t.type === 'refund' && /termin|clos|ferm/i.test(String(t.description ?? ''))) ?? tx.find(t => t.type === 'refund' && !t.merchant_name);
      if (last) missed.push({ id, merchantId: c.merchantId, amount: centsToUsd(Math.abs(Number(last.amount_minor ?? 0))), at: last.occurred_at ?? null });
    } catch { errors.push(`Historique illisible pour la carte ${id}.`); }
  }
  let unknownTransfers: any[] = [];
  try { const list = ((await sp('GET', '/payouts')).data as any[]) ?? []; const ids = new Set((await db.collection('transfers').get()).docs.map(d => d.id));
    unknownTransfers = list.filter(p => !ids.has(String(p.client_reference))).map(p => ({ id: p.id, reference: p.client_reference, status: p.status, total: p.total }));
  } catch { errors.push('Liste des transferts illisible chez le prestataire.'); }
  return { cards: provider.length, unknownCards, differentCards, missed, unknownTransfers, errors: errors.slice(0, 5) };
}
