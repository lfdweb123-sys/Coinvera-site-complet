import ContactForm from './ContactForm';
import { turnstileConfigured, turnstileSiteKey } from '@/lib/turnstile';
export const dynamic = 'force-dynamic';   // la clé Turnstile est lue au moment de la requête
export default function Page() { return <ContactForm siteKey={turnstileConfigured() ? turnstileSiteKey() : ''} />; }
