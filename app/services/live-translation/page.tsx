import { seo } from '@/lib/seo';
import { Languages, PhoneCall, ShieldCheck } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : appels traduits en direct entre utilisateurs ou vers un téléphone, à la minute ou avec un forfait, en treize langues.';
export const metadata = seo({ title: 'Traducteur d’appels en direct', description, path: '/services/live-translation', keywords: ['traduire un appel en direct', 'traducteur vocal français anglais', 'appel traduit'] });
export default function LiveTranslation() {
  return <ProductPage path="/services/live-translation" description={description} eyebrow="Appels traduits" title="Chacun parle sa langue" sub="Une intelligence artificielle traduit la voix en direct, en ligne ou au téléphone."
    blocks={[[Languages, 'Treize langues', 'Français, anglais, espagnol, allemand, italien, portugais, russe, chinois, japonais, coréen, hindi, indonésien et vietnamien.'], [PhoneCall, 'Deux façons d’appeler', 'Entre utilisateurs Coinvera, ou vers un numéro de téléphone quand l’option est ouverte.'], [ShieldCheck, 'Consentement', 'Chacun est informé et accepte avant la traduction.']]}
    stepsTitle="Un appel en 4 étapes" steps={[['Choisissez les langues', 'La vôtre et celle du correspondant.'], ['Voyez le prix', 'Par minute, avec la durée maximale.'], ['Invitez ou appelez', 'Un lien, ou les deux numéros.'], ['Parlez', 'La voix traduite arrive en direct.']]}
    pointsTitle="Ce qu’il faut savoir" points={['La traduction a un léger délai et peut se tromper : vérifiez les informations importantes.', 'La voix est traitée par un service d’intelligence artificielle et n’est pas enregistrée.', 'Le texte n’est conservé que si les deux participants l’acceptent.', 'Seules les minutes utilisées sont facturées ; le reste revient sur votre solde.']}
    faq={[['Faut-il des écouteurs ?', 'Ils sont conseillés pour éviter l’écho.'], ['Y a-t-il des forfaits ?', 'Oui quand ils sont proposés dans votre espace : à l’heure ou au mois.'], ['Mon correspondant doit-il avoir un compte ?', 'Oui pour un appel en ligne. Non pour un appel téléphonique.']]}
    cta={{ title: 'Prêt à parler au monde ?', text: 'Créez votre compte et lancez votre premier appel.', href: '/dashboard/services/live-translation', label: 'Lancer un appel' }} />;
}
