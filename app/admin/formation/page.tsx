'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { StatusBadge } from '@/components/formation/Status';

const NEW = { id: undefined as string | undefined, name: '', forms: [] as string[], costEur: 0, profileUrl: '', orderUrl: '', notes: '', active: true };
export default function AdminFormation() {
  const [k, setK] = useState(0);
  const d = useData(`/api/admin/formation?k=${k}`);
  const [on, setOn] = useState(false), [offers, setOffers] = useState<Record<string, any> | null>(null), [p, setP] = useState(NEW), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (d.data && !offers) { setOn(d.data.on); setOffers(Object.fromEntries(d.data.offers.map((o: any) => [o.id, o.offer]))); } }, [d.data, offers]);
  if (!d.data || !offers) return <><PageHead title="Création d’entreprise" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (id: string, key: string, v: any) => setOffers({ ...offers, [id]: { ...offers[id], [key]: v } });
  const run = async (f: () => Promise<unknown>, done: string) => { setE(''); setOk(''); setBusy(true); try { await f(); setOk(done); setK(k + 1); } catch (x) { setE(msg(x)); } setBusy(false); };
  const save = () => run(() => api('/api/admin/formation', { method: 'PUT', body: JSON.stringify({ on, offers }) }).then(() => setOffers(null)), 'Tarifs enregistrés.');
  const saveProvider = () => run(async () => { await api('/api/admin/formation', { method: 'POST', body: JSON.stringify({ ...p, costEur: Number(p.costEur) || 0 }) }); setP(NEW); }, 'Prestataire enregistré.');
  const num = (id: string, key: string, label: string) => <div><label htmlFor={`${id}-${key}`}>{label}</label><input id={`${id}-${key}`} className="in" type="number" min="0" step="any" value={offers[id][key]} onChange={x => set(id, key, x.target.value === '' ? 0 : Number(x.target.value))} /></div>;
  const field = (key: 'name' | 'profileUrl' | 'orderUrl' | 'notes' | 'costEur', label: string, type = 'text') => <div><label htmlFor={'p-' + key}>{label}</label><input id={'p-' + key} className="in" type={type} value={p[key]} onChange={x => setP({ ...p, [key]: x.target.value })} /></div>;
  return <div className="stack"><PageHead title="Création d’entreprise" sub="Dossiers, tarifs et prestataires." />
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Dossiers payés</h2><small className="mut">{d.data.drafts} brouillon(s) non payé(s).</small>
      {d.data.orders.map((o: any) => <Link key={o.id} href={`/admin/formation/${encodeURIComponent(o.id)}`} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', color: 'inherit' }}>
        <span style={{ overflowWrap: 'anywhere' }}><b>{o.name || o.title}</b><br /><small className="mut">{o.user} · {o.title} · {o.totalEur} € · {new Date(o.createdAtMs).toLocaleDateString('fr-FR')}</small></span><StatusBadge s={o.status} /></Link>)}
      {!d.data.orders.length && <p className="mut">Aucun.</p>}
    </section>
    <section className="card cb-form"><h2>Tarifs (en euros)</h2>
      <p className="mut">Une offre n’est en vente que si elle est activée et que le coût du prestataire est renseigné. Le prix affiché n’est jamais inférieur à 600 €, et Coinvera garde au moins 1 %.</p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={on} onChange={x => setOn(x.target.checked)} /><span>Activer le service</span></label>
      {d.data.offers.map((o: any) => <div key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 8 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={offers[o.id].active} onChange={x => set(o.id, 'active', x.target.checked)} /><b>{o.label}</b></label>
        <div className="cb-grid">{num(o.id, 'officialEur', 'Frais administratifs')}{num(o.id, 'providerEur', 'Coût du prestataire')}{num(o.id, 'coinveraEur', 'Frais Coinvera')}
          <div><label htmlFor={o.id + '-delay'}>Délai indicatif</label><input id={o.id + '-delay'} className="in" maxLength={80} value={offers[o.id].delay} onChange={x => set(o.id, 'delay', x.target.value)} /></div></div>
        <small className="mut">{o.totalEur ? `Prix de vente enregistré : ${o.totalEur} €` : 'Pas en vente.'}</small>
      </div>)}
      <button className="btn p" disabled={busy} onClick={save}>Enregistrer</button>
    </section>
    <section className="card cb-form"><h2>Prestataires Fiverr</h2>
      {d.data.providers.map((x: any) => <div key={x.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ overflowWrap: 'anywhere' }}><b>{x.name}</b> · {x.costEur} €{x.active ? '' : ' · inactif'}<br /><small>{x.profileUrl && <a href={x.profileUrl} target="_blank" rel="noopener noreferrer">Profil</a>}{x.orderUrl && <> · <a href={x.orderUrl} target="_blank" rel="noopener noreferrer">Commander</a></>}</small></span>
        <button className="btn sm" onClick={() => setP({ ...NEW, ...x })}>Modifier</button></div>)}
      <h3>{p.id ? 'Modifier le prestataire' : 'Ajouter un prestataire'}</h3>
      <div className="cb-grid">{field('name', 'Nom')}{field('costEur', 'Coût (€)', 'number')}{field('profileUrl', 'Lien du profil Fiverr', 'url')}{field('orderUrl', 'Lien de la prestation', 'url')}{field('notes', 'Notes')}</div>
      <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 6 }}><legend>Pays et types pris en charge</legend>
        {d.data.offers.map((o: any) => <label key={o.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.forms.includes(o.id)} onChange={x => setP({ ...p, forms: x.target.checked ? [...p.forms, o.id] : p.forms.filter(f => f !== o.id) })} /><span>{o.label}</span></label>)}</fieldset>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={p.active} onChange={x => setP({ ...p, active: x.target.checked })} /><span>Actif</span></label>
      <button className="btn p" disabled={busy || p.name.trim().length < 2} onClick={saveProvider}>Enregistrer</button>
    </section>
  </div>;
}
