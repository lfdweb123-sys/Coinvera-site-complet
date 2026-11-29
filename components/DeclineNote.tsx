import { TriangleAlert } from 'lucide-react';
// Avertissement affiché sur toutes les pages de cartes : 3 paiements refusés ferment définitivement la carte.
export default function DeclineNote({ compact = false }: { compact?: boolean }) {
  return <p className={'decl-note' + (compact ? ' sm' : '')} role="note"><TriangleAlert size={18} aria-hidden /><span><b>3 paiements refusés ferment définitivement la carte</b>, et vous devrez en acheter une autre. Si le solde de la carte est insuffisant, gelez-la ; sinon rechargez-la suffisamment avant de payer pour éviter tout refus.</span></p>;
}
