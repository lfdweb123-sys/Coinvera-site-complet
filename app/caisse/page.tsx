import { Bell, BarChart3, Check, Clock, CreditCard, FileSpreadsheet, Link2, MessageCircle, Package, Palette, Receipt, Repeat, ShieldCheck, Smartphone, Wallet, X, Zap } from 'lucide-react';
import { CLink, Logo, LogoMark, ThemeSwitch } from '@/lib/caisse/ui';
import { COUNTRIES, PLANS } from '@/lib/caisse/config';
import { CAISSE_URL } from '@/lib/caisse/url';
export const metadata = { alternates: { canonical: CAISSE_URL + '/' } };   // même page sur /caisse et sur le sous-domaine
const FAQ: [string, string][] = [
  ['Je vends déjà sur WhatsApp. Pourquoi changer ?', 'Vous ne changez rien à la façon de discuter : WhatsApp reste votre outil de conversation. La caisse s’occupe de ce que WhatsApp ne sait pas faire : encaisser, suivre chaque commande, relancer et garder l’argent en ordre.'],
  ['Qui paie les frais de transaction ?', 'Le client. Il règle le montant de la commande plus une petite commission affichée avant de payer. Vous recevez dans votre portefeuille le montant exact de la commande, sans retenue.'],
  ['Comment je retire mon argent ?', 'Depuis l’onglet Portefeuille : vous demandez un retrait vers votre compte mobile money (ou bancaire au Nigéria). Il part automatiquement. Les frais de retrait sont affichés avant de confirmer. Par sécurité, un compte de retrait nouvellement saisi ne sert que 24 heures plus tard.'],
  ['Faut-il un compte WhatsApp Business ?', 'Non. Si vous cochez l’option, le lien de paiement part automatiquement par notre compte WhatsApp Business : chaque message livré est facturé à part, sur votre portefeuille. Vous pouvez aussi l’envoyer vous-même depuis votre téléphone, sans frais.'],
  ['Mon client doit-il installer quelque chose ?', 'Non. Il ouvre le lien, choisit mobile money, carte ou virement, et valide. Aucun compte à créer.'],
  ['Dans quels pays ça marche ?', 'Dans les pays pris en charge par notre partenaire de paiement : ' + COUNTRIES.map(c => c.name).join(', ') + '.'],
  ['Y a-t-il une formule gratuite ?', 'Non. Une formule payante est obligatoire, à partir de 4 $ par mois (payée en monnaie locale). Vos ventes et vos produits ne sont pas limités.'],
];
const CMP: [string, string, string][] = [
  ['Suivre les commandes', 'Perdues dans les conversations', 'Une liste claire : à payer, payées, annulées'],
  ['Encaisser', 'Un numéro à donner, des captures à vérifier', 'Un lien de paiement : mobile money, carte ou virement'],
  ['Savoir qu’un client a payé', 'Vous croyez sur parole', 'Confirmation automatique par l’opérateur'],
  ['Relancer un impayé', 'À la main, client après client', 'En un geste, ou automatiquement'],
  ['Présenter vos produits', 'Photos et listes renvoyées à chacun', 'Un catalogue en ligne toujours à jour'],
  ['Votre argent', 'Éparpillé sur plusieurs numéros', 'Un portefeuille unique, retrait quand vous voulez'],
  ['Faire le point', 'Impossible de retrouver le mois dernier', 'Historique, export Excel et statistiques'],
];
const FEATS: [any, string, string][] = [
  [Zap, 'Caisse en 10 secondes', 'Une vente se note en quelques touches, même sur un petit téléphone.'],
  [Link2, 'Lien de paiement', 'Chaque commande a son lien privé. Le client paie sans compte ni application.'],
  [CreditCard, 'Tous les moyens de paiement', 'Mobile money, carte Visa et Mastercard, virement : le client choisit.'],
  [Package, 'Catalogue en ligne', 'Un lien à partager : vos clients choisissent, commandent et paient seuls.'],
  [Repeat, 'Relances des impayés', 'Un message WhatsApp prêt en un geste, ou des relances automatiques par e-mail (Pro), et par WhatsApp en option.'],
  [Wallet, 'Portefeuille et retrait', 'Chaque mouvement est tracé. Retirez vers votre mobile money, versé automatiquement.'],
  [Bell, 'Alertes en direct', 'Installez l’application : chaque paiement s’affiche en notification.'],
  [BarChart3, 'Statistiques de ventes', 'Chiffre d’affaires, meilleurs produits, meilleurs clients, taux de paiement (Pro).'],
  [FileSpreadsheet, 'Export et import', 'Exportez vos commandes vers Excel. Importez vos produits depuis une liste (Pro).'],
  [Palette, 'Catalogue à vos couleurs', 'Votre couleur et un message d’accueil sur votre page boutique (Business).'],
  [Receipt, 'Confirmation au client', 'Un e-mail de paiement confirmé part automatiquement vers votre client (Business).'],
  [ShieldCheck, 'Sécurisé', 'Un paiement n’est validé qu’après confirmation de l’opérateur. Un seul crédit par paiement.'],
];
export default function Landing() {
  return <>
    <header className="cx-top"><div><CLink to="/" aria-label="La caisse, accueil"><Logo small /></CLink><nav className="cx-links cx-grow" aria-label="Sections" style={{ marginLeft: 24 }}><a href="#pourquoi">Pourquoi La caisse</a><a href="#fonctions">Fonctions</a><a href="#tarifs">Tarifs</a><a href="#faq">Questions</a></nav><div className="cx-grow cx-hide-d" /><ThemeSwitch /><CLink to="/connexion" className="cx-btn sm g">Se connecter</CLink><CLink to="/inscription" className="cx-btn sm p">Créer ma caisse</CLink></div></header>
    <main>
      <section className="cx-hero"><div className="cx-in2">
        <h1>Vendez sur WhatsApp.<br /><span style={{ color: 'var(--brand)' }}>Encaissez pour de vrai.</span></h1>
        <p className="lead">Gardez WhatsApp pour discuter avec vos clients. La caisse fait le reste : un lien de paiement pour chaque commande, la confirmation automatique, les relances, et votre argent rangé dans un portefeuille.</p>
        <div className="cx-center cx-cta"><CLink to="/inscription" className="cx-btn p lg">Créer ma caisse</CLink><a href="#pourquoi" className="cx-btn lg">Pourquoi La caisse ?</a></div>
        <div className="cx-trust"><span><Check size={16} />MTN, Moov, Orange, Wave, carte…</span><span><Smartphone size={16} />Installable sur téléphone</span><span><Wallet size={16} />Retrait sur votre mobile money</span></div></div>
        <div className="cx-stage" aria-hidden="true">
          <div className="cx-float"><span className="cx-ic"><Bell size={19} /></span><b>Paiement reçu</b><span>Aïcha K. a payé 15 000 FCFA. Ajouté à votre portefeuille.</span></div>
          <div className="cx-phone"><div className="cx-big"><small>Encaissé aujourd’hui</small><strong>87 500 FCFA</strong></div>
            {[['Aïcha K.', 'Commande n° 42', '15 000', 'Payée', 'cx-badge'], ['Moussa D.', 'Commande n° 43', '32 500', 'À payer', 'cx-badge w'], ['Grâce T.', 'Commande n° 44', '8 000', 'Payée', 'cx-badge']].map(r => <div className="row" key={r[0]}><span><b>{r[0]}</b><small className="cx-mut">{r[1]}</small></span><span style={{ textAlign: 'right' }}><b>{r[2]}</b><span className={r[4]}>{r[3]}</span></span></div>)}
            <div className="row" style={{ background: 'var(--brandsoft)', borderColor: 'transparent', marginBottom: 0 }}><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Link2 size={17} color="var(--brand)" /><b>Envoyer le lien sur WhatsApp</b></span></div></div>
          <div className="cx-float"><span className="cx-ic"><Wallet size={19} /></span><b>Retrait envoyé</b><span>50 000 FCFA versés sur votre mobile money.</span></div></div>
      </section>
      <section className="cx-sec" id="pourquoi"><div className="cx-wrap" style={{ maxWidth: 980 }}><div className="head"><span className="cx-kick">Pourquoi venir ici</span><h2>WhatsApp sert à discuter. Pas à tenir une boutique.</h2><p>Dès que les commandes s’accumulent, tout se mélange. La caisse remet de l’ordre sans vous faire quitter WhatsApp.</p></div>
        <div className="cx-cmp" role="table" aria-label="Comparaison WhatsApp seul et La caisse"><div className="cx-r h" role="row"><div role="columnheader" /><div role="columnheader">WhatsApp seul</div><div role="columnheader">Avec La caisse</div></div>
          {CMP.map(([a, b, c]) => <div className="cx-r" role="row" key={a}><div role="cell">{a}</div><div className="no" role="cell"><X size={17} />{b}</div><div className="yes" role="cell"><Check size={17} />{c}</div></div>)}</div>
        <div className="cx-grid3" style={{ marginTop: 28 }}>{[[MessageCircle, 'Vous ne perdez aucun client', 'Vos clients restent sur WhatsApp. Ils reçoivent juste un lien propre pour payer.'], [Clock, 'Vous gagnez du temps', 'Plus de captures à vérifier ni de relances à écrire un par un.'], [ShieldCheck, 'Vous êtes payé, pour de bon', 'Pas de fausse preuve de paiement : l’opérateur confirme chaque transaction.']].map(([I, t, d]: any) => <div className="cx-card cx-feat" key={t}><span className="cx-ic"><I size={22} /></span><h3>{t}</h3><p className="cx-mut">{d}</p></div>)}</div></div></section>
      <section className="cx-sec alt" id="comment"><div className="cx-wrap"><div className="head"><span className="cx-kick">Comment ça marche</span><h2>Quatre gestes, c’est tout</h2><p>Du message du client à l’argent dans votre portefeuille.</p></div>
        <div className="cx-grid3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>{[['Notez la vente', 'Choisissez vos produits ou saisissez un montant, ajoutez le nom du client.'], ['Envoyez le lien', 'Un bouton ouvre WhatsApp avec le message et le lien de paiement déjà écrits.'], ['Le client paie', 'Mobile money, carte ou virement. Vous êtes prévenu dès que c’est confirmé.'], ['Retirez votre argent', 'Le montant exact arrive dans votre portefeuille. Retirez-le quand vous voulez.']].map(([t, d], i) => <div className="cx-step" key={t}><span className="n">{i + 1}</span><h3>{t}</h3><p className="cx-mut">{d}</p></div>)}</div></div></section>
      <section className="cx-sec" id="fonctions"><div className="cx-wrap"><div className="head"><span className="cx-kick">Fonctions</span><h2>Tout ce qu’il faut pour vendre sérieusement</h2><p>De vrais outils de gestion, simples à utiliser sur un téléphone.</p></div>
        <div className="cx-grid3">{FEATS.map(([I, t, d]) => <div className="cx-card cx-feat" key={t}><span className="cx-ic"><I size={22} /></span><h3>{t}</h3><p className="cx-mut">{d}</p></div>)}</div></div></section>
      <section className="cx-sec alt"><div className="cx-wrap"><div className="head"><span className="cx-kick">Pays</span><h2>Disponible dans votre pays</h2><p>Vos clients règlent avec les moyens de paiement de leur pays.</p></div><div className="cx-chips">{COUNTRIES.map(c => <span className="cx-chip" key={c.cc}>{c.name}</span>)}</div></div></section>
      <section className="cx-sec" id="tarifs"><div className="cx-wrap"><div className="head"><span className="cx-kick">Tarifs</span><h2>Un abonnement simple, sans plafond de ventes</h2><p>Payé en monnaie locale par mobile money. Les frais de transaction sont à la charge du client, jamais du vendeur.</p></div>
        <div className="cx-grid3" style={{ alignItems: 'stretch' }}>{PLANS.map(p => <div key={p.id} className={'cx-card cx-price' + (p.id === 'pro' ? ' hot' : '')}>{p.id === 'pro' && <span className="cx-badge" style={{ justifySelf: 'start' }}>Le plus choisi</span>}<h3>{p.name}</h3><div className="amt">{p.usd} $<small className="cx-mut" style={{ fontSize: 16, fontWeight: 600 }}> /mois</small></div><p className="cx-mut cx-sm">{p.pitch}</p>
          <ul>{p.inherits && <li className="inh">{p.inherits}</li>}{p.highlights.map(f => <li key={f}><Check size={16} />{f}</li>)}</ul><div style={{ flex: 1 }} /><CLink to="/inscription" className={'cx-btn w' + (p.id === 'pro' ? ' p' : '')}>Choisir {p.name}</CLink></div>)}</div>
        <p className="cx-mut cx-sm" style={{ textAlign: 'center', marginTop: 20 }}>Aucune formule gratuite. Montant converti en monnaie locale au taux du jour au moment du paiement.</p></div></section>
      <section className="cx-sec alt" id="faq"><div className="cx-wrap" style={{ maxWidth: 780 }}><div className="head"><span className="cx-kick">Questions</span><h2>Questions fréquentes</h2></div><div className="cx-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></div></section>
      <section className="cx-wrap" style={{ padding: '76px 20px' }}><div className="cx-band"><LogoMark size={54} /><h2 style={{ color: 'inherit' }}>Prêt à encaisser sans courir après l’argent ?</h2><p>Créez votre caisse en deux minutes et envoyez votre premier lien de paiement.</p><CLink to="/inscription" className="cx-btn lg">Créer ma caisse</CLink></div></section>
    </main>
    <footer className="cx-foot"><div className="cx-wrap"><div className="cx-cols">
      <div style={{ display: 'grid', gap: 14, alignContent: 'start', maxWidth: 340 }}><Logo /><p className="cx-mut cx-sm">Le moyen simple d’encaisser vos clients WhatsApp par mobile money, carte ou virement, et de garder vos ventes en ordre.</p></div>
      <div><h4>La caisse</h4><ul><li><a href="#pourquoi">Pourquoi La caisse</a></li><li><a href="#fonctions">Fonctions</a></li><li><a href="#tarifs">Tarifs</a></li><li><a href="#faq">Questions</a></li></ul>
        <h4 style={{ marginTop: 28 }}>Mon compte</h4><ul><li><CLink to="/connexion">Se connecter</CLink></li><li><CLink to="/inscription">Créer ma caisse</CLink></li></ul></div>
      <div><h4>Coinvera</h4><ul><li><a href="https://www.coinvera.me/terms">Conditions d’utilisation</a></li><li><a href="https://www.coinvera.me/privacy">Confidentialité</a></li><li><a href="https://www.coinvera.me/contact">Contact</a></li><li><a href="https://www.coinvera.me">coinvera.me</a></li></ul></div></div>
      <div className="cx-barx"><span>© {new Date().getFullYear()} Coinvera LLC. La caisse est un service Coinvera.</span><ThemeSwitch /></div></div></footer>
  </>;
}
