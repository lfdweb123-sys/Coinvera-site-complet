'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
// Administration des transferts internationaux : activation, marge, fiche expéditeur (notre société), limites, transferts en cours.
const COMMON: [string, string][] = [['account_name', 'Nom'], ['country', 'Pays (code à 2 lettres)'], ['state', 'État ou région'], ['city', 'Ville'], ['address', 'Adresse'], ['post_code', 'Code postal']];
const COMPANY: [string, string][] = [...COMMON, ['registration_number', 'Numéro d’immatriculation']];
const REP: [string, string][] = [...COMMON, ['date_of_birth', 'Date de naissance (AAAA-MM-JJ)'], ['country_of_birth', 'Pays de naissance'], ['id_number', 'Numéro de la pièce'], ['id_country', 'Pays de la pièce']];
const PSTATUS: Record<string, string> = { none: 'Non renseignée', submitted: 'En cours d’examen', verified: 'Vérifiée', rejected: 'Refusée' };
export default function AdminTransferts() {
  const d = useData('/api/admin/transfers'), confirm = useConfirm();
  const [s, setS] = useState({ enabled: false, flat: '1', bps: '250' }), [lim, setLim] = useState({ per_transfer: '', daily: '' });
  const [company, setCompany] = useState<Record<string, string>>({}), [rep, setRep] = useState<Record<string, string>>({ id_type: 'passport' });
  const [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const x = d.data; if (!x) return; setS({ enabled: x.settings.enabled, flat: String(x.settings.flat), bps: String(x.settings.bps) }); setLim({ per_transfer: x.limits?.per_transfer ?? '', daily: x.limits?.daily ?? '' }); }, [d.data]);
  const run = async (f: () => Promise<unknown>, done: string) => { setE(''); setOk(''); setBusy(true); try { await f(); setOk(done); d.reload?.(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const call = (method: string, b: unknown) => api('/api/admin/transfers', { method, body: JSON.stringify(b) });
  const fields = (list: [string, string][], v: Record<string, string>, set: (x: Record<string, string>) => void, p: string) => list.map(([k, label]) => <div key={k}><label htmlFor={p + k}>{label}</label><input id={p + k} className="in" maxLength={200} value={v[k] ?? ''} onChange={x => set({ ...v, [k]: x.target.value })} /></div>);
  const x = d.data;
  return <div className="stack"><PageHead title="Transferts d’argent" sub="Envois internationaux : banque, mobile money et retrait en espèces." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    {x?.error && <p className="err" role="alert">{x.error}</p>}
    {x && <section className="card cb-form"><h2>Réglages</h2>
      <p className="mut" style={{ margin: 0 }}>Portefeuille : {x.wallet ? `${x.wallet.available} $ (${x.wallet.mode === 'live' ? 'production' : 'test'})` : 'illisible'} · Destinations : {x.methods}{x.blocked ? `, dont ${x.blocked} en attente de la fiche expéditeur` : ''}</p>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" checked={s.enabled} onChange={v => setS({ ...s, enabled: v.target.checked })} /> Service ouvert aux utilisateurs</label>
      <div className="cb-grid"><div><label htmlFor="mf">Marge fixe ($)</label><input id="mf" className="in" inputMode="decimal" value={s.flat} onChange={v => setS({ ...s, flat: v.target.value })} /></div>
        <div><label htmlFor="mb">Marge en pourcentage (points de base)</label><input id="mb" className="in" inputMode="numeric" value={s.bps} onChange={v => setS({ ...s, bps: v.target.value })} /><small className="mut">250 = 2,5 %. Minimum {x.floorBps} pour ne jamais travailler à perte.</small></div></div>
      <button className="btn p" disabled={busy} onClick={() => run(() => call('PUT', { enabled: s.enabled, flat: Number(s.flat.replace(',', '.')), bps: Number(s.bps) }), 'Réglages enregistrés.')}>Enregistrer</button></section>}
    {x && <section className="card cb-form"><h2>Fiche expéditeur</h2>
      <p className="mut" style={{ margin: 0 }}>État : {PSTATUS[x.profile?.status] ?? 'inconnu'}{x.profile?.review_note ? ` · ${x.profile.review_note}` : ''}. Certaines destinations exigent votre société vérifiée ou son représentant. Les champs laissés vides ne sont pas modifiés.</p>
      <h3 style={{ margin: 0 }}>Société</h3><div className="cb-grid">{fields(COMPANY, company, setCompany, 'c_')}</div>
      <h3 style={{ margin: 0 }}>Représentant</h3><div className="cb-grid">{fields(REP, rep, setRep, 'r_')}<div><label htmlFor="r_t">Type de pièce</label><select id="r_t" className="in" value={rep.id_type} onChange={v => setRep({ ...rep, id_type: v.target.value })}><option value="passport">Passeport</option><option value="national_id">Carte d’identité</option><option value="driving_license">Permis de conduire</option><option value="resident_card">Carte de séjour</option><option value="other">Autre</option></select></div></div>
      <button className="btn p" disabled={busy || !(Object.values(company).some(Boolean) || Object.entries(rep).some(([k, v]) => k !== 'id_type' && v))} onClick={() => run(() => call('POST', { action: 'profile', ...(Object.values(company).some(Boolean) ? { company } : {}), ...(Object.entries(rep).some(([k, v]) => k !== 'id_type' && v) ? { representative: rep } : {}) }), 'Fiche envoyée pour vérification.')}>Envoyer</button></section>}
    {x && <section className="card cb-form"><h2>Limites de sécurité</h2><p className="mut" style={{ margin: 0 }}>Pour l’ensemble des utilisateurs. Vide = aucune limite.</p>
      <div className="cb-grid"><div><label htmlFor="lp">Par transfert ($)</label><input id="lp" className="in" inputMode="decimal" value={lim.per_transfer} onChange={v => setLim({ ...lim, per_transfer: v.target.value })} /></div><div><label htmlFor="ld">Par jour ($)</label><input id="ld" className="in" inputMode="decimal" value={lim.daily} onChange={v => setLim({ ...lim, daily: v.target.value })} /></div></div>
      <button className="btn p" disabled={busy} onClick={() => run(() => call('POST', { action: 'limits', per_transfer: lim.per_transfer.trim() || null, daily: lim.daily.trim() || null }), 'Limites enregistrées.')}>Enregistrer</button></section>}
    {x && <section className="card cb-form"><h2>Transferts en cours</h2>
      {!x.open.length ? <p className="mut" style={{ margin: 0 }}>Aucun transfert en cours.</p> : x.open.map((t: any) => <div key={t.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>{t.country} · {t.amount} $ · {t.to.name} {t.to.tail} · <b>{t.status === 'review' ? 'À vérifier' : 'En cours'}</b><br /><small className="mut">{t.id} · utilisateur {t.merchantId}</small></span>
        {t.status === 'review' && <span style={{ display: 'flex', gap: 8 }}>{(['confirm', 'refund'] as const).map(k => <button key={k} className="btn" disabled={busy} onClick={async () => { if (await confirm({ title: k === 'confirm' ? 'Confirmer l’envoi ?' : 'Rembourser ?', message: k === 'confirm' ? 'À faire seulement si le transfert a bien été livré.' : 'À faire seulement si le transfert n’est pas parti.', confirmLabel: k === 'confirm' ? 'Confirmer' : 'Rembourser', danger: k === 'refund' })) run(() => call('POST', { action: 'resolve', id: t.id, decision: k }), 'Transfert réglé.'); }}>{k === 'confirm' ? 'Confirmer' : 'Rembourser'}</button>)}</span>}
      </div>)}</section>}
  </div>;
}
