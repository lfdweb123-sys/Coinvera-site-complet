import Link from 'next/link';
import { PageHead } from '@/components/Bits';
import { SERVICES } from '@/lib/services-list';
export default function Page() {
  return <div className="stack"><PageHead title="Services internationaux" sub="Tous les services, payés avec votre solde." />
    <div className="cb-grid">{SERVICES.map(s => <Link key={s.id} href={s.app} className="card cb-form" style={{ color: 'inherit' }}><h2>{s.title}</h2><p className="mut">{s.text}</p></Link>)}</div>
    <p><Link href="/dashboard/services/orders">Mes commandes</Link> · <Link href="/dashboard/services/subscriptions">Mes abonnements</Link> · <Link href="/dashboard/services/transactions">Transactions</Link></p>
  </div>;
}
