// Rappel en tête d'une fenêtre de paiement : le paiement se fait aussi par Mobile Money (affiché seulement quand ce moyen est actif pour le service concerné).
export default function MomoNote({ show }: { show: boolean }) {
  return show ? <p className="momo-note" role="note"><b>Mobile Money accepté.</b> Vous pouvez payer par Mobile Money, virement bancaire ou crypto.</p> : null;
}
