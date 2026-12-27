'use client';
import { useRouter } from 'next/navigation';
export default function WithdrawTabs({ on }: { on: 'crypto' | 'momo' }) {
  const r = useRouter(); const tab = (k: 'crypto' | 'momo', href: string, label: string) => <button type="button" className={on === k ? 'on' : ''} aria-current={on === k ? 'page' : undefined} onClick={() => on !== k && r.push(href)}>{label}</button>;
  return <div className="tabs" role="group" aria-label="Type de retrait">{tab('crypto', '/dashboard/withdrawals', 'Retrait crypto')}{tab('momo', '/dashboard/retrait-momo', 'Retrait mobile money')}</div>;
}
