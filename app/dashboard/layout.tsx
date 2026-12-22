import Shell from '@/components/Shell';
import './responsive.css';
import { USER_GROUPS } from '@/lib/menus';
import { CAISSE_URL } from '@/lib/caisse/url';
export const metadata = { robots: { index: false, follow: false } };
const groups = USER_GROUPS.map(g => ({ title: g.title, items: g.items.map(([h, label, icon]) => (h === '/caisse' ? { href: CAISSE_URL, label, icon, external: true } : { href: '/dashboard' + h, label, icon })) }));
export default function L({ children }: { children: React.ReactNode }) { return <Shell groups={groups} quick={['/dashboard', '/dashboard/transactions', '/dashboard/withdrawals', '/dashboard/api']}>{children}</Shell>; }
