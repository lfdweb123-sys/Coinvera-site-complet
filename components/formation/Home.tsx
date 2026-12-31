'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { newId } from '@/components/comms/Messaging';
import { StatusBadge } from './Status';

const eur = (n: number) => `${n.toLocaleString('fr-FR')} €`;
export default function FormationHome() {
  const d = useData('/api/formation'), router = useRouter();
  const [country, setCountry] = useState(''), [formKey, setFormKey] = useState(''), [e, setE] = useState(''), [busy, setBusy] = useState(false);
  const offers: any[] = d.data?.offers ?? [], orders: any[] = d.data?.orders ?? [];
  const countries = [...new Map(offers.map(o => [o.country, o.countryName])).entries()], types = offers.filter(o => o.country === country), offer = offers.find(o => o.id === formKey);
  const start = async () => {
    setE(''); setBusy(true);
    try { const r = await api('/api/formation', { method: 'POST', body: JSON.stringify({ formId: formKey, requestId: newId() }) }); router.push(`/dashboard/services/company-formation/${encodeURIComponent(r.id)}`); }
    catch (x) { setE(msg(x)); setBusy(false); }
  };
  return <div className="stack"><PageHead title="Création d’entreprise" sub="États-Unis, Royaume-Uni, Allemagne, Émirats arabes unis et Estonie." />
    <section className="card cb-form"><h2>Nouveau dossier</h2><Err m={e || d.error} />
      {!offers.length && !d.loading && <p className="mut">Aucune offre n’est ouverte pour le moment.</p>}
      {offers.length > 0 && <>
        <div className="cb-grid">
          <div><label htmlFor="cf-c">Pays</label><select id="cf-c" className="in" value={country} onChange={x => { setCountry(x.target.value); setFormKey(''); }}><option value="">Choisir…</option>{countries.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
          <div><label htmlFor="cf-t">Type de société</label><select id="cf-t" className="in" value={formKey} disabled={!country} onChange={x => setFormKey(x.target.value)}><option value="">Choisir…</option>{types.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select></div>
        </div>
        {offer && <div style={{ display: 'grid', gap: 8 }}>
          <b>{eur(offer.totalEur)}{offer.delay ? ` · délai indicatif : ${offer.delay}` : ''}</b>
          <h3>Conditions d’éligibilité</h3><ul>{offer.eligibility.map((x: string) => <li key={x}>{x}</li>)}</ul>
          <h3>À savoir</h3><ul>{offer.info.map((x: string) => <li key={x}>{x}</li>)}</ul>
          <small className="mut">Sources officielles : {offer.sources.map(([t, u]: [string, string], i: number) => <span key={u}>{i > 0 && ' · '}<a href={u} target="_blank" rel="noopener noreferrer">{t}</a></span>)}</small>
          <button className="btn p" disabled={busy} onClick={start}>Commencer</button>
        </div>}
      </>}
    </section>
    <section className="card cb-form"><h2>Mes dossiers</h2>{!orders.length && !d.loading && <Empty title="Aucun dossier" />}
      {orders.map(o => <Link key={o.id} href={`/dashboard/services/company-formation/${encodeURIComponent(o.id)}`} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', color: 'inherit' }}>
        <span><b>{o.name || o.title}</b><br /><small className="mut">{o.country} · {o.title} · {new Date(o.createdAtMs).toLocaleDateString('fr-FR')}{o.totalEur ? ` · ${eur(o.totalEur)}` : ''}</small></span><StatusBadge s={o.status} /></Link>)}
    </section>
  </div>;
}
