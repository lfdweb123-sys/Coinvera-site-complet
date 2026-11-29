'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import HeroSlider from '@/components/HeroSlider';
import CtaLink from '@/components/Cta';
import { CardLogos } from '@/components/Logos';
// Hero : le texte de gauche suit l'illustration. Cartes virtuelles (achat) puis paiement. Les deux textes restent dans la page (même cellule de grille : la hauteur ne saute pas).
export default function HeroBody({ tot, docs }: { tot: string; docs: string }) {
  const [i, setI] = useState(0);
  return <div className="wrap"><div className="hero-txt">
    <div className={'hero-pane' + (i === 0 ? ' on' : '')} aria-hidden={i !== 0} {...(i !== 0 ? { inert: true } : {})}>
      <h2 className="h1like">Votre carte virtuelle,<br /><em>prête en quelques minutes.</em></h2>
      <p className="lead">Achetez une carte Visa ou Mastercard virtuelle, rechargez-la quand vous voulez et payez vos achats, abonnements et publicités en ligne partout dans le monde. Gelez-la ou dégelez-la en un clic.</p>
      <p className="lead-s">Achetez, rechargez, gelez en un clic.</p>
      <div className="hero-cta"><CtaLink className="btn p lg" guest={['/register', 'Obtenir ma carte']} user={['/dashboard/mes-cartes', 'Mes cartes']}><ArrowRight size={18} /></CtaLink><Link className="btn ghost lg" href="/cartes">Voir les cartes</Link></div>
      <div className="trust"><CardLogos label="Cartes" /><span><Check size={16} color="#5EE2B0" />Création instantanée</span></div></div>
    <div className={'hero-pane' + (i === 1 ? ' on' : '')} aria-hidden={i !== 1} {...(i !== 1 ? { inert: true } : {})}>
      <h1>Acceptez les cartes.<br /><em>Retirez en crypto.</em></h1>
      <p className="lead">Vos clients paient par Visa ou Mastercard. Le produit de vos ventes est crédité sur votre solde Coinvera, puis envoyé en USDT sur votre portefeuille, à la demande ou automatiquement.</p>
      <p className="lead-s">Encaissez par carte, retirez en USDT.</p>
      <div className="hero-cta"><CtaLink className="btn p lg" guest={['/register', 'Commencer gratuitement']} user={['/dashboard', 'Accéder au tableau de bord']}><ArrowRight size={18} /></CtaLink><a className="btn ghost lg" href={docs}>Documentation</a></div>
      <div className="trust trust-pay"><CardLogos label="Cartes acceptées" /><span><Check size={16} color="#5EE2B0" />Commission de {tot} %</span></div></div>
  </div><HeroSlider index={i} onIndex={setI} /></div>;
}
