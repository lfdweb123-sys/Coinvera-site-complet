'use client';
import { useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money } from '@/components/comms/Messaging';
export default function Page() {
  const d = useData('/api/services/transactions');
  return <div className="stack"><PageHead title="Transactions des services" sub="Les mouvements de votre solde liés aux services internationaux." /><Err m={d.error} />
    <section className="card cb-form">{d.data && !d.data.rows.length && <Empty title="Aucune transaction" />}
      {d.data?.rows.map((r: any) => <div key={r.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>{r.label}<br /><small className="mut">{r.atMs ? new Date(r.atMs).toLocaleString('fr-FR') : ''}</small></span><b style={{ whiteSpace: 'nowrap' }}>{r.units > 0 ? '+' : '−'} {money(Math.abs(r.units))}</b></div>)}
    </section>
  </div>;
}
