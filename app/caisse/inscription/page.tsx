import CaisseAuth from '@/lib/caisse/auth';
export const metadata = { title: 'Créer ma caisse' };
export default function P() { return <CaisseAuth mode="register" />; }
