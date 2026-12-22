'use client';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '@/lib/client';
import { useCaisse } from '@/lib/caisse/app';
import { useApi } from '@/lib/caisse/data';
import PayFlow from '@/lib/caisse/payflow';
import { dateFr, fmt } from '@/lib/caisse/ui';
import { Head, Sheet, Skeleton } from '@/lib/caisse/bits';
import { WaOption } from '@/lib/caisse/waoption';
export default function Abonnement() {
  const { me, reload, toast, verify } = useCaisse(), s = me.shop, { data, loading, error } = useApi<any>('/api/caisse/plans'); const [pick, setPick] = useState<any>(null);
  return <><Head title="Abonnement" sub={s.subActive ? `Formule ${s.plan} active jusqu’au ${dateFr(s.subUntil)}.` : 'Choisissez une formule pour activer votre caisse.'} />
    {!s.subActive && <div className="cx-warnb" style={{ marginBottom: 16 }}>Sans abonnement actif, vous ne pouvez ni créer de commandes ni recevoir de paiements via votre catalogue. Votre portefeuille reste accessible.</div>}
    {error && <div className="cx-err">{error}</div>}{loading ? <Skeleton /> : <div className="cx-grid3" style={{ alignItems: 'stretch' }}>{data?.plans.map((p: any) => <div key={p.id} className={'cx-card cx-price' + (p.id === 'pro' ? ' hot' : '')}>{s.plan === p.id && s.subActive && <span className="cx-badge" style={{ justifySelf: 'start' }}>Formule actuelle</span>}<h3>{p.name}</h3><div className="amt">{p.local ? `${fmt(p.local)} ${data.label}` : `${p.usd} $`}<small className="cx-mut" style={{ fontSize: 15, fontWeight: 600 }}> /30 jours</small></div><p className="cx-mut cx-sm">{p.pitch}</p><ul>{p.inherits && <li className="inh">{p.inherits}</li>}{p.highlights.map((f: string) => <li key={f}><Check size={16} />{f}</li>)}</ul>
      <div style={{ flex: 1 }} /><button className={'cx-btn w' + (p.id === 'pro' ? ' p' : '')} disabled={!p.local || s.tester} onClick={() => me.emailVerified ? setPick(p) : verify()}>{s.tester ? 'Compte de test' : s.plan === p.id && s.subActive ? 'Prolonger de 30 jours' : 'Choisir ' + p.name}</button></div>)}</div>}
    <div style={{ marginTop: 18 }}><WaOption /></div>
    {pick && data && <Sheet title={`Payer la formule ${pick.name}`} onClose={() => setPick(null)}><p className="cx-mut">Montant : <b style={{ color: 'var(--ink)' }}>{fmt(pick.local)} {data.label}</b> pour 30 jours.</p>
      <PayFlow methods={[...data.methods, ...(pick.online ?? [])]} label={data.label} amountText={`${fmt(pick.local)} ${data.label}`} cta="Payer" start={b => api('/api/caisse/subscribe', { method: 'POST', body: JSON.stringify({ planId: pick.id, ...b }) })} poll={id => api(`/api/caisse/pays/${id}`)} otp={(id, c) => api(`/api/caisse/pays/${id}/otp`, { method: 'POST', body: JSON.stringify({ otp: c }) })} banksUrl="/api/caisse/public/banks" defaultEmail={me.email} onPaid={async () => { await reload(); toast('Abonnement activé'); setTimeout(() => setPick(null), 1500); }} /></Sheet>}</>;
}
