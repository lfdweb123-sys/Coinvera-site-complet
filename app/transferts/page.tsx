import { seo } from '@/lib/seo';
import { Send, Landmark, Smartphone, Banknote, ShieldCheck, ReceiptText, RotateCcw, Eye } from 'lucide-react';
import { Header, Footer } from '@/components/Site';
import PageHero from '@/components/PageHero';
import CtaLink from '@/components/Cta';
import { Ld } from '@/components/Ld';
import { SITE } from '@/lib/site';
export const metadata = seo({ title: 'Envoyer de l’argent à l’étranger', description: 'Coinvera : envoyez de l’argent à l’étranger vers un compte bancaire, un mobile money ou un retrait en espèces. Prix affiché avant de confirmer.', path: '/transferts', keywords: ['Coinvera transfert d’argent', 'envoyer de l’argent à l’étranger', 'transfert mobile money', 'transfert international', 'retrait en espèces'] });
const MODES = [[Landmark, 'Compte bancaire', 'L’argent arrive sur le compte bancaire du bénéficiaire, dans la devise de la destination choisie.'], [Smartphone, 'Mobile money', 'Le bénéficiaire reçoit la somme sur son portefeuille mobile, avec le réseau que vous choisissez.'], [Banknote, 'Retrait en espèces', 'Le bénéficiaire retire l’argent avec un code de retrait, à transmettre par vos soins.']];
const F = [[Eye, 'Prix connu d’avance', 'Frais, total débité et montant estimé reçu s’affichent avant votre confirmation.'], [RotateCcw, 'Remboursement en cas d’échec', 'Un transfert non livré revient en entier sur votre solde, frais compris.'], [ShieldCheck, 'Envoi protégé', 'La double authentification est obligatoire pour envoyer de l’argent.'], [ReceiptText, 'Reçu et justificatif', 'Reçu par e-mail à la livraison, et justificatif téléchargeable lorsqu’il est disponible.']];
const STEPS = [['Créez votre compte', 'Inscription gratuite, adresse e-mail vérifiée, puis activez la double authentification.'], ['Alimentez votre solde', 'Avec vos encaissements ou une recharge depuis votre tableau de bord.'], ['Choisissez la destination', 'Pays, mode de réception, montant et bénéficiaire.'], ['Confirmez et suivez', 'Vérifiez le prix, confirmez, puis suivez l’état du transfert.']];
const FAQ = [['Vers quels pays puis-je envoyer de l’argent ?', 'La liste des destinations et des modes de réception disponibles s’affiche dans votre tableau de bord, sur la page Transferts d’argent.'], ['Combien coûte un transfert ?', 'Les frais dépendent de la destination et du montant. Ils sont affichés avec le total avant toute confirmation.'], ['Combien de temps faut-il ?', 'Le délai indicatif dépend de la destination et du mode de réception ; il n’est pas garanti.'], ['Que se passe-t-il si le transfert échoue ?', 'Le montant et les frais sont remis sur votre solde.'], ['Puis-je aussi recevoir des virements ?', 'Oui, avec un compte bancaire personnel en USD, GBP ou EUR, ouvert après vérification d’identité et selon votre pays de résidence.']];
const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
export default function Transferts() {
  return <><Header /><Ld j={faq} /><Ld j={{ '@context': 'https://schema.org', '@type': 'WebPage', url: SITE + '/transferts', name: 'Envoyer de l’argent à l’étranger', inLanguage: 'fr' }} />
    <PageHero v={1} eyebrow="Transferts" title="Envoyez de l’argent à l’étranger" sub="Vers un compte bancaire, un mobile money ou un retrait en espèces, directement depuis votre solde Coinvera." />
    <main><section className="sec"><div className="wrap"><div className="g3">{MODES.map(([I, t, d]: any) => <div className="card feat" key={t}><div className="ic"><I size={22} /></div><h2 style={{ fontSize: 22 }}>{t}</h2><p>{d}</p></div>)}</div></div></section>
      <section className="sec soft"><div className="wrap"><div className="stt c"><span className="ey">Comment ça marche</span><h2>Un envoi en <em>4 étapes</em></h2></div>
        <div className="g4">{STEPS.map(([t, d], i) => <div className="step" key={t}><i>{i + 1}</i><h3>{t}</h3><p className="mut" style={{ margin: 0 }}>{d}</p></div>)}</div></div></section>
      <section className="sec"><div className="wrap"><div className="stt c"><span className="ey">Avantages</span><h2>Envoyez <em>en confiance</em></h2></div>
        <div className="g4">{F.map(([I, t, d]: any) => <div className="card feat" key={t}><div className="ic"><I size={22} /></div><h3>{t}</h3><p>{d}</p></div>)}</div></div></section>
      <section className="sec soft"><div className="wrap" style={{ maxWidth: 820 }}><div className="stt c"><span className="ey">Questions fréquentes</span><h2>Vos questions, <em>nos réponses</em></h2></div>
        {FAQ.map(([q, a]) => <details className="faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
      <section className="sec"><div className="wrap"><div className="cta"><h2 style={{ color: '#fff' }}><Send size={26} aria-hidden /> Prêt à envoyer ?</h2><p style={{ margin: '14px auto 24px', maxWidth: 520 }}>Créez votre compte et préparez votre premier transfert.</p>
        <CtaLink className="btn w lg" guest={['/register', 'Créer mon compte']} user={['/dashboard/transferts', 'Envoyer de l’argent']} /></div></div></section></main><Footer /></>;
}
