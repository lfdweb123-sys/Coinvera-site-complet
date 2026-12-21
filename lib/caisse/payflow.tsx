'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Smartphone } from 'lucide-react';
import { msg } from '@/lib/client';
import { fmt } from './ui';
export type Meth = { id: string; name: string; flow: string; phone: boolean; dial: string | null; otpLabel: string | null; min: number };
type Pay = { id: string; status: string; amount: number; label: string; paymentUrl: string | null; bank: { name: string; number: string; bankName: string } | null; error: string | null; flow: string };
const FAILS: Record<string, string> = { payment_rejected: 'Le paiement a été refusé par l’opérateur. Vérifiez le numéro et le solde, puis réessayez.', payment_failed: 'Le paiement a échoué. Vous n’avez pas été débité.', provider_timeout: 'Le service de paiement n’a pas répondu. Si vous avez été débité, contactez le support.' };
/** Paiement mobile money : choix de l'opérateur, numéro, (code OTP), puis suivi jusqu'à la confirmation. `start` crée le paiement, `poll` le relit (toujours côté serveur). */
export default function PayFlow({ methods, label, amountText, start, poll, onPaid, cta }: { methods: Meth[]; label: string; amountText: string; start: (b: { methodId: string; phone?: string; otp?: string }) => Promise<Pay>; poll: (id: string) => Promise<Pay>; onPaid: () => void; cta: string }) {
  const [m, setM] = useState(methods.length === 1 ? methods[0].id : ''), [phone, setPhone] = useState(''), [otp, setOtp] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [pay, setPay] = useState<Pay | null>(null); const done = useRef(false);
  const cur = methods.find(x => x.id === m);
  useEffect(() => { if (!pay || ['paid', 'failed', 'expired', 'closed', 'unknown', 'review'].includes(pay.status)) return; let stop = false;
    const t = setInterval(async () => { try { const p = await poll(pay.id); if (!stop) setPay(p); } catch { /* on réessaie au prochain tour */ } }, 4000); return () => { stop = true; clearInterval(t); }; }, [pay?.id, pay?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pay?.status === 'paid' && !done.current) { done.current = true; onPaid(); } }, [pay?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (e: React.FormEvent) => { e.preventDefault(); if (!cur) return; setBusy(true); setErr(''); try { const p = await start({ methodId: cur.id, phone: cur.phone ? phone : undefined, otp: cur.flow === 'otp' ? otp : undefined }); setPay(p); if (p.paymentUrl && p.status === 'awaiting') window.location.href = p.paymentUrl; } catch (x) { setErr(msg(x)); } setBusy(false); };
  if (pay?.status === 'paid') return <div className="cx-okb" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Check size={20} /><b>Paiement confirmé. Merci !</b></div>;
  if (pay && ['failed', 'expired', 'closed', 'unknown', 'review'].includes(pay.status)) return <div className="cx-form"><div className="cx-err" role="alert">{pay.status === 'review' ? 'Paiement en cours de vérification par notre équipe.' : FAILS[pay.error ?? ''] ?? 'Le paiement n’a pas abouti. Vous pouvez réessayer.'}</div>{pay.status !== 'review' && <button className="cx-btn" onClick={() => { setPay(null); setOtp(''); }}>Réessayer</button>}</div>;
  if (pay) return <div className="cx-form" aria-live="polite"><div className="cx-row"><span className="cx-spin" /><b>{pay.bank ? 'En attente de votre virement' : 'Validez le paiement sur votre téléphone'}</b></div>
    {pay.bank ? <div className="cx-card" style={{ display: 'grid', gap: 4 }}><span className="cx-mut cx-sm">Virez exactement {fmt(pay.amount)} {pay.label} vers :</span><b>{pay.bank.number}</b><span>{pay.bank.name} · {pay.bank.bankName}</span></div> : <p className="cx-mut">Une demande de {fmt(pay.amount)} {pay.label} vient d’être envoyée au {phone}. Ouvrez-la et saisissez votre code secret. Cette page se met à jour toute seule.</p>}
    {pay.paymentUrl && <a className="cx-btn" href={pay.paymentUrl}><ExternalLink size={16} />Ouvrir la page de paiement</a>}</div>;
  return <form className="cx-form" onSubmit={go}>
    <div className="cx-meth" role="radiogroup" aria-label="Opérateur">{methods.map(x => <button type="button" role="radio" aria-checked={m === x.id} key={x.id} className={'cx-mbtn' + (m === x.id ? ' on' : '')} onClick={() => setM(x.id)}><Smartphone size={20} /><span>{x.name}</span></button>)}</div>
    {cur?.phone && <label className="cx-lab">Numéro de téléphone<input className="cx-in" required inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder={cur.dial ? `+${cur.dial} …` : ''} /></label>}
    {cur?.flow === 'otp' && <label className="cx-lab">{cur.otpLabel ?? 'Code OTP'}<input className="cx-in" required inputMode="numeric" maxLength={8} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} /></label>}
    {err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn p w" disabled={busy || !cur}>{busy ? 'Envoi…' : `${cta} ${amountText}`}</button></form>;
}
