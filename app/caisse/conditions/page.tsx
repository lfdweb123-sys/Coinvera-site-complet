import { CaisseDoc } from '@/lib/caisse/shell';
import { CAISSE_TERMS } from '@/lib/caisse/legal';
import { CAISSE_URL } from '@/lib/caisse/url';
export const metadata = { title: CAISSE_TERMS.title, description: 'Conditions d’utilisation de La caisse : abonnement, frais, paiements et retraits.', alternates: { canonical: CAISSE_URL + '/conditions' } };
export default function P() { return <CaisseDoc d={CAISSE_TERMS} />; }
