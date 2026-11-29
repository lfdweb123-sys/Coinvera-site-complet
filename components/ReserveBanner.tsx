'use client';
import Link from 'next/link';
import { Snowflake } from 'lucide-react';
import { useData } from '@/lib/client';
// Bandeau affiché quand la réserve de sécurité des cartes pro n'est pas couverte (solde Coinvera < 2 frais de refus, ou négatif).
export default function ReserveBanner() {
  const r = useData('/api/scarab/reserve'), x = r.data;
  if (!x || x.ok) return null;
  const d = (n: number) => n.toFixed(2).replace('.', ',') + ' $';
  return <div className="rsv-note" role="alert"><Snowflake size={20} aria-hidden /><div>
    <b>{x.negative ? `Votre solde Coinvera est négatif de ${d(-x.balance)}.` : `Votre solde Coinvera (${d(x.balance)}) est inférieur à la réserve de sécurité de ${d(x.needed)}.`}</b>
    <p>Vos cartes Virtuals cards pro sont gelées et leurs détails masqués, sans perte d’argent : cette réserve couvre les frais d’un paiement refusé. Ajoutez au moins {d(x.missing)} à votre solde, elles seront dégelées automatiquement.{x.negative ? ` Sans régularisation sous 7 jours${x.debtDays != null ? ` (jour ${Math.min(x.debtDays, 7)}/7)` : ''}, vos cartes seront fermées et leur solde remboursé sur votre solde Coinvera.` : ''}</p>
    <Link className="btn p" href="/dashboard/balances">Alimenter mon solde</Link></div></div>;
}
