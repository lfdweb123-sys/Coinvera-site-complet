import { Smartphone, Bitcoin, Landmark, Banknote } from 'lucide-react';
// Rappel visible sous la bannière : le paiement se fait aussi par Mobile Money (en plus de la crypto et du virement).
export default function MomoBand({ what = 'votre solde et vos cartes', fiat = false }: { what?: string; fiat?: boolean }) {
  return <section className="momo-band" aria-label="Moyens de paiement"><div className="wrap"><span className="mb-ic" aria-hidden><Smartphone size={22} /></span>
    <p><b>Payez aussi par Mobile Money.</b> Rechargez {what} par Mobile Money, par virement bancaire ou en crypto (USDT, USDC), selon votre pays.</p>
    <ul aria-label="Moyens acceptés"><li><Smartphone size={15} aria-hidden /> Mobile Money</li><li><Landmark size={15} aria-hidden /> Virement</li>{fiat && <li><Banknote size={15} aria-hidden /> Fiat</li>}<li><Bitcoin size={15} aria-hidden /> Crypto</li></ul></div></section>;
}
