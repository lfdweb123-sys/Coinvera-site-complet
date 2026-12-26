import ContactForm from '@/lib/caisse/contact';
import { CaisseFooter, CaisseHeader } from '@/lib/caisse/shell';
import { CAISSE_URL } from '@/lib/caisse/url';
import { turnstileConfigured } from '@/lib/turnstile';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contact', description: 'Écrivez à l’équipe de La caisse.', alternates: { canonical: CAISSE_URL + '/contact' } };
export default function P() { return <><CaisseHeader /><main className="cx-sec"><div className="cx-wrap" style={{ maxWidth: 620 }}><ContactForm robot={turnstileConfigured()} /></div></main><CaisseFooter /></>; }
