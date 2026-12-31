import { seo } from '@/lib/seo';
import { Building2, FileCheck2, MessagesSquare } from 'lucide-react';
import ProductPage from '@/components/ProductPage';
const description = 'Coinvera : ouvrez votre société aux États-Unis, au Royaume-Uni, en Allemagne, aux Émirats ou en Estonie et suivez votre dossier en ligne.';
export const metadata = seo({ title: 'Création d’entreprise à l’étranger', description, path: '/services/company-formation', keywords: ['créer une LLC depuis l’Afrique', 'créer une société au Royaume-Uni', 'créer une entreprise en Estonie'] });
export default function CompanyFormation() {
  return <ProductPage path="/services/company-formation" description={description} eyebrow="Création d’entreprise" title="Créez votre société à l’étranger" sub="LLC ou C-Corp aux États-Unis, Ltd au Royaume-Uni, GmbH ou UG en Allemagne, Free Zone aux Émirats, OÜ en Estonie. À partir de 600 €."
    blocks={[[Building2, 'Cinq pays', 'Un formulaire adapté à chaque pays et type de société.'], [FileCheck2, 'Dossier vérifié', 'Vos informations sont relues avant transmission.'], [MessagesSquare, 'Suivi en ligne', 'Statuts, messages et documents officiels au même endroit.']]}
    stepsTitle="Votre dossier en 4 étapes" steps={[['Choisissez le pays', 'Et le type de société.'], ['Remplissez', 'Le brouillon s’enregistre tout seul.'], ['Ajoutez les pièces et payez', 'Le prix est affiché avant.'], ['Suivez', 'Jusqu’à la remise des documents.']]}
    pointsTitle="Ce qu’il faut savoir" points={['L’immatriculation est décidée par le registre du pays ; ni le délai ni l’acceptation ne sont garantis.', 'Aucun compte bancaire ni numéro fiscal n’est garanti.', 'En Allemagne, un notaire intervient.', 'L’e-Residency estonienne n’est ni un visa, ni un permis de séjour.', 'Les frais annuels ne sont pas compris.']}
    faq={[['Faut-il habiter dans le pays ?', 'Non dans la plupart des cas, mais certaines démarches demandent une adresse locale, un représentant ou une présence.'], ['Mes documents sont-ils protégés ?', 'Ils sont chiffrés et visibles seulement par vous et l’équipe qui traite le dossier.'], ['Puis-je annuler ?', 'Oui, avec remboursement intégral tant que la vérification n’a pas commencé.']]}
    cta={{ title: 'Prêt à vous lancer ?', text: 'Ouvrez votre dossier, vous le terminez à votre rythme.', href: '/dashboard/services/company-formation', label: 'Ouvrir un dossier' }} />;
}
