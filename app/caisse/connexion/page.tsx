import CaisseAuth from '@/lib/caisse/auth';
export const metadata = { title: 'Connexion' };
export default function P() { return <CaisseAuth mode="login" />; }
