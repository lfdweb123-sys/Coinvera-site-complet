'use client';
import Link from 'next/link';
import { Snowflake } from 'lucide-react';
import { useData } from '@/lib/client';
import Dismissible from '@/components/Dismissible';
// Bandeau affiché quand la réserve de sécurité des cartes pro n'est pas couverte (solde Coinvera < 2 frais de refus, ou négatif).
export default function ReserveBanner() {
  const r = useData('/api/scarab/reserve'), x = r.data;
  if (!x || x.ok || !x.hasCards) return null;   // inutile tant que l'utilisateur n'a aucune carte pro
  const d = (n: number) => n.toFixed(2).replace('.', ',') + ' $';
  return <Dismissible id={x.negative ? 'rsv-neg' : 'rsv'}><div className="rsv-note" role="alert"><Snowflake size={20} aria-hidden /><div>
    <b>{x.negative ? `Votre solde Coinvera est négatif de ${d(x.debt)}.` : `Votre solde Coinvera (${d(x.balance)}) est inférieur à la réserve de sécurité de ${d(x.needed)}.`}</b>
    <p>Les détails de vos cartes Virtuals cards pro sont masqués et celles qui n’ont plus de fonds sont gelées, sans perte d’argent : cette réserve couvre les frais d’un paiement refusé. Ajoutez au moins {d(x.missing)} à votre solde, elles seront dégelées automatiquement.{x.negative ? ' Vos cartes ne sont jamais fermées pour cette raison.' : ''}</p>
    <Link className="btn p" href="/dashboard/balances">Alimenter mon solde</Link></div></div></Dismissible>;
}
