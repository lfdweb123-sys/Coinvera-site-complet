import { CaisseDoc } from '@/lib/caisse/shell';
import { CAISSE_PRIVACY } from '@/lib/caisse/legal';
import { CAISSE_URL } from '@/lib/caisse/url';
export const metadata = { title: CAISSE_PRIVACY.title, description: 'Politique de confidentialité de La caisse : données des vendeurs et de leurs clients.', alternates: { canonical: CAISSE_URL + '/confidentialite' } };
export default function P() { return <CaisseDoc d={CAISSE_PRIVACY} />; }
