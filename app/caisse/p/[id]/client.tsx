'use client';
import { use, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { papi, Loader } from '@/lib/caisse/app';
import PayFlow from '@/lib/caisse/payflow';
import { ThemeSwitch, fmt, initial } from '@/lib/caisse/ui';
import { CAISSE_ERR } from '@/lib/caisse/errors';
export default function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params); const [o, setO] = useState<any>(null), [err, setErr] = useState(''), [paid, setPaid] = useState(false), [sel, setSel] = useState<{ pay?: number } | null>(null);
  useEffect(() => { papi(`/api/caisse/public/order/${id}`).then(setO).catch(e => setErr(e?.status === 404 ? 'Ce lien de paiement est introuvable.' : (CAISSE_ERR[e.message] ?? 'Service momentanément indisponible. Réessayez.'))); }, [id]);
  if (!o && !err) return <Loader />;
  return <div className="cx-pay" style={o?.shop.brandColor ? { ['--brand' as any]: o.shop.brandColor, ['--brand2' as any]: o.shop.brandColor } : undefined}><div className="cx-row" style={{ width: '100%', maxWidth: 480, justifyContent: 'space-between', flexWrap: 'nowrap' }}><span className="cx-shophead">{o && <span className="cx-av" style={{ width: 40, height: 40, fontSize: 17, borderRadius: 12 }}>{initial(o.shop.name)}</span>}<b style={{ font: '800 18px Manrope,Inter,sans-serif' }}>{o?.shop.name ?? ''}</b></span><ThemeSwitch /></div>
    {err ? <div className="box"><div className="cx-card cx-err" role="alert">{err}</div></div> : <div className="box">
      <div className="cx-card" style={{ display: 'grid', gap: 12 }}><div><span className="cx-mut cx-sm">Paiement sécurisé</span><h2 style={{ fontSize: 24 }}>Votre commande</h2><span className="cx-mut cx-sm">Commande n° {o.no}</span></div>
        <div className="cx-list">{o.items.map((i: any, k: number) => <div className="cx-item" key={k}><span>{i.qty} × {i.name}</span><b>{fmt(i.price * i.qty)} {o.label}</b></div>)}</div>
        <div className="cx-item" style={{ borderTop: '1px solid var(--line)' }}><span className="cx-mut">Frais de service</span><span>{fmt((sel?.pay ?? o.pay) - o.total)} {o.label}</span></div>
        <div className="cx-total"><span>À payer</span><span>{fmt(sel?.pay ?? o.pay)} {o.label}</span></div></div>
      <div className="cx-card">{o.status === 'paid' || paid ? <div className="cx-okb"><b>Cette commande est payée. Merci !</b></div> : o.status === 'cancelled' ? <div className="cx-err">Cette commande a été annulée par le vendeur.</div> : !o.methods.length ? <div className="cx-err">Aucun moyen de paiement disponible pour ce montant.</div> :
        <><h3 style={{ marginBottom: 14 }}>Choisissez votre moyen de paiement</h3><PayFlow methods={o.methods} label={o.label} amountText={`${fmt(o.pay)} ${o.label}`} cta="Payer" onSelect={setSel} start={b => papi(`/api/caisse/public/order/${id}/pay`, { method: 'POST', body: JSON.stringify(b) })} poll={pid => papi(`/api/caisse/public/order/${id}/pay?pay=${pid}`)} otp={(pid, c) => papi(`/api/caisse/public/order/${id}/pay/otp`, { method: 'POST', body: JSON.stringify({ payId: pid, otp: c }) })} banksUrl="/api/caisse/public/banks" defaultEmail={o.customerEmail ?? ''} onPaid={() => setPaid(true)} /></>}</div>
      <p className="cx-mut cx-xs" style={{ textAlign: 'center', display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}><ShieldCheck size={14} />Paiement sécurisé. Le vendeur ne voit jamais vos informations de paiement.</p></div>}</div>;
}
