'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, msg } from '@/lib/client';
import { Empty, PageHead, RoundAction } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { countryName, tvCountries } from '@/lib/tv/countries';
import { Receipt } from 'lucide-react';
import { Checkout, type Selection } from './Order';

function CountrySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const list = useMemo(tvCountries, []);
  return <div><label htmlFor="tv-c">Pays</label><select id="tv-c" className="in" value={value} onChange={x => onChange(x.target.value)}><option value="">Choisir un pays</option>{list.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>;
}
function useCatalog(path: string) {
  const [data, setData] = useState<any>(null), [e, setE] = useState(''), [loading, setLoading] = useState(false);
  useEffect(() => { let live = true; setData(null); setE(''); if (!path) return; setLoading(true);
    api(path).then(d => live && setData(d)).catch(x => live && setE(msg(x))).finally(() => live && setLoading(false));
    return () => { live = false; }; }, [path]);
  return { data, e, loading };
}
const Choice = ({ on, onClick, logo, children }: { on: boolean; onClick: () => void; logo?: string; children: React.ReactNode }) =>
  <button type="button" className={'btn' + (on ? ' p' : '')} aria-pressed={on} onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', height: 'auto', minHeight: 48 }}>
    {logo && <img src={logo} alt="" width={36} height={24} style={{ objectFit: 'contain', borderRadius: 4, background: '#fff' }} />}<span>{children}</span></button>;
const grid = { display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' } as const;

/** Montant d'une carte : valeurs proposées, ou montant libre entre le minimum et le maximum. */
function GiftBuy({ g }: { g: any }) {
  const [amount, setAmount] = useState('');
  const n = Number(amount);
  return <div style={{ display: 'grid', gap: 10 }}>
    <h3 style={{ fontSize: 18, margin: 0 }}>{g.name}</h3>
    {g.netflix && <p className="mut" style={{ margin: 0 }}>Valable uniquement pour un compte du pays : {countryName(g.country)}.</p>}
    {g.amounts.length ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{g.amounts.map((a: number) => <button key={a} type="button" className={'btn sm' + (n === a ? ' p' : '')} onClick={() => setAmount(String(a))}>{a} {g.currency}</button>)}</div>
      : <div><label htmlFor="tv-a">Montant ({g.currency}, de {g.min} à {g.max})</label><input id="tv-a" className="in" type="number" inputMode="decimal" min={g.min} max={g.max} value={amount} onChange={x => setAmount(x.target.value)} /></div>}
    <Checkout selection={{ source: 'g', id: g.id, country: g.country, amount: n || undefined }} netflix={g.netflix} countryLabel={countryName(g.country)} ready={n > 0} />
  </div>;
}

export function GiftShop() {
  const [country, setCountry] = useState(''), [q, setQ] = useState(''), [sel, setSel] = useState('');
  const d = useCatalog(country ? `/api/tv/catalog?view=gifts&country=${country}` : '');
  const all: any[] = d.data?.gifts ?? [], list = all.filter(g => g.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60), g = all.find(x => x.id === sel);
  return <div className="stack"><PageHead title="Cartes cadeaux" sub="Payées avec votre solde, le code s’affiche dans vos commandes."><RoundAction icon={Receipt} label="commandes" href="/dashboard/services/orders" /></PageHead>
    <section className="card cb-form"><CountrySelect value={country} onChange={v => { setCountry(v); setSel(''); setQ(''); }} />
      {d.data && !d.data.enabled && <Empty title="Ce service n’est pas encore activé." />}
      <Err m={d.e} />{d.loading && <p className="mut">Chargement…</p>}
      {all.length > 0 && <><input className="in" aria-label="Rechercher une carte" placeholder="Rechercher une carte" value={q} onChange={x => setQ(x.target.value)} />
        <div style={grid}>{list.map(x => <Choice key={x.id} on={x.id === sel} logo={x.logo} onClick={() => setSel(x.id)}>{x.name}</Choice>)}</div></>}
      {d.data?.enabled && !d.loading && !all.length && <Empty title="Aucune carte disponible pour ce pays." />}
    </section>
    {g && <section className="card cb-form"><GiftBuy key={g.id} g={g} /></section>}
  </div>;
}

function TvBuy({ op, country }: { op: any; country: string }) {
  const [sub, setSub] = useState(''), [name, setName] = useState(''), [e, setE] = useState(''), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [amount, setAmount] = useState('');
  const b = useCatalog(op.bouquets ? `/api/tv/catalog?view=bouquets&operator=${op.id}` : '');
  const clean = sub.replace(/[\s.-]/g, ''), okSub = /^[A-Za-z0-9]{5,20}$/.test(clean);
  const check = async () => { setE(''); setName(''); setBusy(true); try { setName((await api('/api/tv/orders', { method: 'POST', body: JSON.stringify({ action: 'validate', id: op.id, subscriber: clean }) })).name); } catch (x) { setE(msg(x)); } setBusy(false); };
  const selection: Selection = { source: op.source, id: op.id, country, ...(op.bouquets ? { code } : { amount: Number(amount) || undefined }) };
  const ready = okSub && (op.bouquets ? !!code && !!name : Number(amount) > 0);
  return <div style={{ display: 'grid', gap: 10 }}>
    <h3 style={{ fontSize: 18, margin: 0 }}>{op.name}</h3>
    <div><label htmlFor="tv-s">Numéro d’abonné ou de carte à puce</label><input id="tv-s" className="in" inputMode="numeric" autoComplete="off" value={sub} onChange={x => { setSub(x.target.value); setName(''); setE(''); }} /></div>
    {op.validates ? <><button className="btn" disabled={busy || !okSub} onClick={check}>{busy ? 'Vérification…' : 'Vérifier'}</button>{name && <p className="okm" role="status">Abonné : {name}</p>}</>
      : <p className="mut" style={{ margin: 0 }}>Le nom de l’abonné ne peut pas être vérifié pour cet opérateur : relisez bien le numéro avant de payer.</p>}
    <Err m={e || b.e} />
    {op.bouquets ? <div><label htmlFor="tv-b">Bouquet</label><select id="tv-b" className="in" value={code} onChange={x => setCode(x.target.value)}><option value="">{b.loading ? 'Chargement…' : 'Choisir un bouquet'}</option>{(b.data?.bouquets ?? []).map((p: any) => <option key={p.code} value={p.code}>{p.name} · {p.amount} {op.currency}</option>)}</select></div>
      : <div><label htmlFor="tv-m">Montant ({op.currency}{op.min ? `, minimum ${op.min}` : ''}{op.max ? `, maximum ${op.max}` : ''})</label><input id="tv-m" className="in" type="number" inputMode="decimal" min={op.min} max={op.max} value={amount} onChange={x => setAmount(x.target.value)} /></div>}
    <Checkout selection={selection} subscriber={clean} customerName={name} countryLabel={countryName(country)} ready={ready} />
  </div>;
}

export function TvShop() {
  const [country, setCountry] = useState(''), [sel, setSel] = useState('');
  const d = useCatalog(country ? `/api/tv/catalog?view=tv&country=${country}` : '');
  const ops: any[] = d.data?.operators ?? [], cards: any[] = d.data?.gifts ?? [];
  const op = ops.find(o => `${o.source}:${o.id}` === sel), card = cards.find(g => `c:${g.id}` === sel);
  return <div className="stack"><PageHead title="TV et streaming" sub="Réabonnement TV et cartes prépayées, payés avec votre solde."><RoundAction icon={Receipt} label="commandes" href="/dashboard/services/orders" /></PageHead>
    <section className="card cb-form"><CountrySelect value={country} onChange={v => { setCountry(v); setSel(''); }} />
      {d.data && !d.data.enabled && <Empty title="Ce service n’est pas encore activé." />}
      <Err m={d.e} />{d.loading && <p className="mut">Chargement…</p>}
      {ops.length > 0 && <><b>Réabonnement TV</b><div style={grid}>{ops.map(o => <Choice key={o.source + o.id} on={sel === `${o.source}:${o.id}`} onClick={() => setSel(`${o.source}:${o.id}`)}>{o.name}</Choice>)}</div></>}
      {cards.length > 0 && <><b>Cartes prépayées TV et streaming</b><div style={grid}>{cards.map(g => <Choice key={g.id} on={sel === `c:${g.id}`} logo={g.logo} onClick={() => setSel(`c:${g.id}`)}>{g.name}</Choice>)}</div></>}
      {d.data?.enabled && !d.loading && !ops.length && !cards.length && <Empty title="Aucune offre TV disponible pour ce pays." />}
    </section>
    {op && <section className="card cb-form"><TvBuy key={sel} op={op} country={country} /></section>}
    {card && <section className="card cb-form"><GiftBuy key={sel} g={card} /></section>}
  </div>;
}
