'use client';
import type { Field } from '@/lib/formation/forms';
import { shown } from '@/lib/formation/forms';
const ISO = 'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(' ');
let cache: [string, string][] | null = null;
export const allCountries = () => cache ??= (() => { const n = new Intl.DisplayNames(['fr'], { type: 'region' }); return ISO.map(c => [c, n.of(c) ?? c] as [string, string]).sort((a, b) => a[1].localeCompare(b[1], 'fr')); })();
export function Fields({ fields, values, onChange, disabled, prefix }: { fields: Field[]; values: Record<string, string>; onChange: (v: Record<string, string>) => void; disabled?: boolean; prefix: string }) {
  return <div className="cb-grid">{fields.filter(x => shown(x, values)).map(x => {
    const id = `${prefix}-${x.key}`, v = values[x.key] ?? '', set = (val: string) => onChange({ ...values, [x.key]: val });
    const label = <label htmlFor={id}>{x.label}{!x.required && <span className="mut"> (facultatif)</span>}</label>;
    const help = <small className="mut">{x.origin === 'legal' ? 'Exigé par le registre ou la loi.' : 'Demandé par le prestataire.'}{x.help ? ' ' + x.help : ''}</small>;
    if (x.type === 'check') return <div key={x.key}><label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input id={id} type="checkbox" disabled={disabled} checked={v === 'yes'} onChange={e => set(e.target.checked ? 'yes' : '')} /><span>{x.label}</span></label>{help}</div>;
    const options = x.type === 'country' ? allCountries() : x.options;
    return <div key={x.key}>{label}
      {options ? <select id={id} className="in" disabled={disabled} value={v} onChange={e => set(e.target.value)}><option value="">Choisir…</option>{options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        : x.type === 'textarea' ? <textarea id={id} className="in" rows={3} maxLength={2000} disabled={disabled} value={v} onChange={e => set(e.target.value)} />
        : <input id={id} className="in" maxLength={200} disabled={disabled} value={v} type={x.type === 'phone' ? 'tel' : x.type === 'number' ? 'number' : x.type} step={x.type === 'number' ? 'any' : undefined} inputMode={x.type === 'number' ? 'decimal' : undefined} onChange={e => set(e.target.value)} />}
      {help}</div>;
  })}</div>;
}
