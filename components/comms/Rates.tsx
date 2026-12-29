'use client';
import { useState } from 'react';
import { api, msg } from '@/lib/client';
import { Err } from '@/components/Wizard';
import { money } from '@/components/comms/Messaging';
const CC = ['FR', 'BE', 'CH', 'CA', 'US', 'GB', 'DE', 'ES', 'IT', 'PT', 'NL', 'BJ', 'TG', 'CI', 'SN', 'CM', 'BF', 'ML', 'NE', 'GN', 'GA', 'CG', 'CD', 'NG', 'GH', 'KE', 'ZA', 'MA', 'DZ', 'TN', 'EG', 'BR', 'MX', 'IN', 'AE', 'AU'];
const names = typeof Intl !== 'undefined' ? new Intl.DisplayNames(['fr'], { type: 'region' }) : null;
/** Tarifs du moment pour un pays, lus en direct. */
export function Rates({ channel }: { channel: 'sms' | 'whatsapp' }) {
  const [country, setCountry] = useState('FR'), [r, setR] = useState<any>(null), [e, setE] = useState(''), [busy, setBusy] = useState(false);
  const load = async () => { setE(''); setR(null); setBusy(true); try { setR(await api(`/api/comms/rates?country=${country}`)); } catch (x) { setE(msg(x)); } setBusy(false); };
  const line = (label: string, v: number | null) => (v ? <p style={{ margin: 0 }}>{label} : <b>{money(v)}</b></p> : null);
  return <section className="card cb-form" aria-labelledby="rt"><h2 id="rt">Tarifs par pays</h2>
    <div><label htmlFor="rc">Pays de destination</label><select id="rc" className="in" value={country} onChange={x => { setCountry(x.target.value); setR(null); }}>{CC.map(c => <option key={c} value={c}>{names?.of(c) ?? c}</option>)}</select></div>
    <button className="btn" disabled={busy} onClick={load}>{busy ? 'Lecture…' : 'Voir'}</button><Err m={e} />
    {r?.closed && <p className="mut">L’envoi vers ce pays n’est pas ouvert.</p>}
    {r && !r.closed && (channel === 'sms' ? <>{line('SMS (par segment, au plus)', r.sms)}{line('MMS', r.mms)}{!r.sms && !r.mms && <p className="mut">Le prix exact s’affiche avant l’envoi.</p>}</> : <>{line('Message libre', r.whatsapp)}{line('Message avec modèle', r.whatsappTemplate)}</>)}
  </section>;
}
