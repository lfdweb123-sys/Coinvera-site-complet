'use client';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
// Visite guidée de la barre latérale : une phrase par menu, « Suivant » passe au menu suivant (le menu concerné est mis en évidence).
// « Ignorer » (ou la fin de la visite) la ferme pour de bon : elle ne revient plus pour cet utilisateur sur cet appareil.
const TIPS: Record<string, string> = {
  '': 'Votre solde, vos paiements récents et vos raccourcis en un coup d’œil.',
  '/transactions': 'Tous les paiements reçus de vos clients.',
  '/payments': 'Créez un lien de paiement à envoyer à un client.',
  '/withdrawals': 'Retirez votre argent vers votre portefeuille crypto.',
  '/retrait-momo': 'Retirez votre argent sur votre numéro mobile money.',
  '/cards': 'Obtenez une carte virtuelle standard pour payer en ligne.',
  '/envoi-sms': 'Envoyez des SMS à un ou plusieurs contacts.',
  '/sms-recus': 'Lisez les SMS reçus sur vos numéros et répondez.',
  '/numeros-dedies': 'Achetez et gérez vos numéros pour les SMS.',
  '/services/tv': 'Réabonnez une TV ou achetez une carte TV et streaming.',
  '/services/gift-cards': 'Achetez des cartes cadeaux par pays.',
  '/services/orders': 'Retrouvez vos codes, reçus et états de commande.',
  '/services/vpn': 'Prenez un abonnement VPN de 1 à 12 mois.',
  '/services/dedicated-ip': 'Louez une IP fixe ISP dédiée.',
  '/services/subscriptions': 'Vos accès, renouvellements et expirations.',
  '/services': 'Tous les services internationaux.',
  '/services/company-formation': 'Ouvrez et suivez votre dossier de société.',
  '/services/live-translation': 'Appels traduits en direct et forfaits.',
  '/services/transactions': 'Les mouvements de solde des services.',
  '/services/exchange': 'Achetez ou vendez des cryptomonnaies et suivez vos ordres.',
  '/domaines': 'Recherchez, achetez et gérez vos noms de domaine.',
  '/emails-pro': 'Créez des adresses e-mail à votre nom de domaine.',
  '/webmail': 'Lisez et envoyez vos e-mails professionnels.',
  '/transferts': 'Envoyez de l’argent à l’étranger : banque, mobile money ou espèces.',
  '/carte-pro': 'Une carte virtuelle Visa pro avec des frais fixes.',
  '/mes-cartes': 'Retrouvez, rechargez et gérez toutes vos cartes.',
  '/smspva': 'Achetez ou louez un numéro pour recevoir vos codes WhatsApp et SMS.',
  '/numeros': 'Un numéro pour recevoir votre code WhatsApp ou telegram.',
  '/proxnum': 'Une autre source de numéros WhatsApp et telegram.',
  '/esim': 'Des forfaits data eSIM pour voyager sans carte SIM.',
  '/mes-numeros': 'Tous vos numéros achetés ou loués, au même endroit.',
  '/balances': 'Le détail de vos soldes disponibles et réservés.',
  '/reports': 'Téléchargez vos relevés et vos rapports.',
  '/activate': 'Activez votre accès pour encaisser avec l’API et les plugins.',
  '/api': 'Vos clés API pour encaisser depuis votre site.',
  '/woocommerce': 'Les plugins prêts à installer sur votre boutique.',
  '/webhooks': 'Recevez des notifications automatiques sur votre serveur.',
  '/caisse': 'Encaissez vos ventes WhatsApp avec La caisse (s’ouvre dans un nouvel onglet).',
  '/settings': 'Votre profil, votre sécurité et vos préférences.',
  '/support': 'Écrivez-nous dès que vous avez besoin d’aide.',
};
const HL = 'guide-hl';
export default function SidebarGuide({ items, uid }: { items: { href: string; label: string }[]; uid: string }) {
  const tipKey = (h: string) => (h.startsWith('http') ? '/caisse' : h.replace(/^\/dashboard/, ''));
  const steps = items.filter(i => TIPS[tipKey(i.href)] !== undefined);
  const key = `cv_guide_${uid}`;
  const [show, setShow] = useState(false), [i, setI] = useState(0);
  useEffect(() => { let done = false; try { done = localStorage.getItem(key) === '1'; } catch { /* stockage indisponible : la visite s'affiche */ } if (done || !steps.length) return; const t = setTimeout(() => setShow(true), 1200); return () => clearTimeout(t); }, [key, steps.length]);
  const cur = steps[Math.min(i, steps.length - 1)];
  useEffect(() => {
    document.querySelectorAll('.' + HL).forEach(e => e.classList.remove(HL));
    if (!show || !cur) return;
    const el = document.querySelector(`nav.side a.it[href="${cur.href}"]`); el?.classList.add(HL); el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return () => { el?.classList.remove(HL); };
  }, [show, cur]);
  const close = () => { setShow(false); try { localStorage.setItem(key, '1'); } catch { /* sans stockage : réapparaîtra */ } };
  useEffect(() => { if (!show) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); });
  if (!show || !cur) return null;
  const last = i >= steps.length - 1, tip = TIPS[tipKey(cur.href)];
  return <div className="guide" role="dialog" aria-modal="false" aria-labelledby="guide-t" aria-live="polite">
    <button type="button" className="guide-x" aria-label="Ignorer la visite guidée" onClick={close}><X size={16} /></button>
    <div className="guide-n">{i + 1} / {steps.length}</div>
    <b id="guide-t">{cur.label}</b>
    <p>{tip}</p>
    <div className="guide-b">
      <button type="button" className="guide-skip" onClick={close}>Ignorer</button>
      <span className="guide-nav">
        {i > 0 && <button type="button" className="btn sm" aria-label="Menu précédent" onClick={() => setI(i - 1)}><ChevronLeft size={16} /></button>}
        <button type="button" className="btn sm p" onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Terminer' : <>Suivant <ChevronRight size={16} style={{ verticalAlign: -3 }} /></>}</button>
      </span>
    </div>
  </div>;
}
