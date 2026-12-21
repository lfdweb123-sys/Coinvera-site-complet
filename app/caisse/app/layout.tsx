import AppShell from '@/lib/caisse/app';
export const metadata = { robots: { index: false, follow: false } };
export default function L({ children }: { children: React.ReactNode }) { return <AppShell>{children}</AppShell>; }
