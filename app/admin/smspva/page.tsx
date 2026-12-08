'use client';
import { useEffect, useRef, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
import { day } from '@/components/Bits';
// Suivi du compte SMSPVA : un solde SMSPVA insuffisant empêche d'obtenir ou de recevoir les codes (les utilisateurs sont alors remboursés) ; un karma bas limite l'accès à l'API (erreur 411).
const ST: Record<string, string> = { reserved: 'Achat en cours', review: 'Vérification', preparing: 'Préparation', waiting: 'En attente du code', received: 'Code reçu', failed: 'Remboursé' };
const usd = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const OPEN = ['reserved', 'review', 'preparing', 'waiting'];
const post = (body: object) => api('/api/admin/smspva', { method: 'POST', body: JSON.stringify(body) });
export default function AdminSmspva() {
  const ask = useConfirm(); const { data, error, loading, reload } = useData('/api/admin/smspva'); const a = data?.account, counts = data?.counts ?? {};
  const [f, setF] = useState({ target: '', phone: '', service: '', country: '', providerId: '', code: '' }), [note, setNote] = useState(''), [busy, setBusy] = useState(false); const set = (k: string, v: string) => setF(x => ({ ...x, [k]: v }));
  // Champs préremplis par l'adresse (?email=…&phone=…&service=…&country=…&code=…&order=…) ou par un clic sur une commande SMSPVA en cours ci-dessous.
  useEffect(() => { try { const q = new URLSearchParams(window.location.search); setF(x => ({ ...x, target: q.get('email') ?? q.get('user') ?? x.target, phone: q.get('phone') ?? x.phone, service: q.get('service') ?? x.service, country: (q.get('country') ?? x.country).toUpperCase(), providerId: q.get('order') ?? x.providerId, code: q.get('code') ?? x.code })); } catch { /* sans adresse */ } }, []);
  // Aucune commande ne doit rester bloquée : la page relit les commandes ouvertes chez SMSPVA à l'ouverture, puis chaque minute tant qu'elle est ouverte.
  const synced = useRef(false);
  useEffect(() => { const run = () => post({ action: 'sync' }).then(() => reload()).catch(() => {}); if (!synced.current) { synced.current = true; run(); } const t = setInterval(run, 60_000); return () => clearInterval(t); }, [reload]);
  const find = async () => { setBusy(true); setNote(''); try { const r = await post({ action: 'find', phone: f.phone, service: f.service }); if (!r.found) setNote('Aucune commande trouvée chez SMSPVA pour ce numéro et ce service (renseignez le pays et, si possible, le code).'); else { setF(x => ({ ...x, providerId: String(r.providerId), country: r.countries.length === 1 ? r.countries[0] : x.country })); setNote(`Commande SMSPVA n° ${r.providerId} trouvée (indicatif ${r.dial}${r.countries.length > 1 ? ` : pays possibles ${r.countries.join(', ')}` : ''}).`); } } catch (e) { setNote(msg(e)); } setBusy(false); };
  const assign = async () => { if (!(await ask({ title: 'Attribuer ce numéro ?', message: `Le numéro ${f.phone} (${f.service}, ${f.country}) sera ajouté au compte ${f.target}, sans aucun débit.` }))) return; setBusy(true); setNote('');
    try { const r = await post({ action: 'assign', target: f.target, phone: f.phone, service: f.service, country: f.country, providerId: f.providerId ? Number(f.providerId) : undefined, code: f.code || undefined }); setNote(`Fait : ${r.merchant.fullName || r.merchant.email} (${r.merchant.merchantCode}) — commande ${r.status === 'received' ? 'avec code' : r.status === 'waiting' ? 'en attente du code' : 'sans code (clôturée chez SMSPVA)'}.`); reload(); } catch (e) { setNote(msg(e)); } setBusy(false); };
  const refund = async (id: string) => { if (!(await ask({ title: 'Rembourser cette commande ?', message: 'La commande est annulée chez SMSPVA si elle existe encore, puis le montant est remis sur le solde de l’utilisateur (une seule fois).', danger: true }))) return; try { await post({ action: 'refund', id }); reload(); } catch (e) { setNote(msg(e)); } };
  const fill = (o: any) => setF({ ...f, providerId: String(o.orderId), service: o.service ?? f.service, country: String(o.country ?? '').length === 2 ? String(o.country).toUpperCase() : f.country, phone: `${o.countryCode ?? ''}${o.phoneNumber ?? ''}`, code: o.sms?.code ?? '' });
  return <div className="stack"><h1 style={{ margin: 0 }}>Numéros SMSPVA</h1>
    <div className="card stack"><h3 style={{ margin: 0 }}>Ajouter un numéro acheté chez SMSPVA au compte d’un utilisateur</h3>
      <p className="mut" style={{ margin: 0 }}>Gratuit pour l’utilisateur : le numéro (et son code) apparaît dans « SMSPVA numbers » et il peut le racheter ensuite. Cliquez « Rechercher » pour retrouver la commande chez SMSPVA, ou « Préremplir » sur une commande en cours plus bas.</p>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))' }}>
        <input className="in" placeholder="E-mail, M-… ou identifiant" aria-label="Utilisateur" value={f.target} onChange={e => set('target', e.target.value)} />
        <input className="in" placeholder="Numéro (indicatif seulement avec + ou 00)" aria-label="Numéro" value={f.phone} onChange={e => set('phone', e.target.value)} />
        <input className="in" placeholder="Service (ex. opt20)" aria-label="Service" value={f.service} onChange={e => set('service', e.target.value)} />
        <input className="in" placeholder="Pays (ex. DE)" aria-label="Pays" maxLength={2} value={f.country} onChange={e => set('country', e.target.value.toUpperCase())} />
        <input className="in" placeholder="N° commande SMSPVA (facultatif)" aria-label="Commande SMSPVA" inputMode="numeric" value={f.providerId} onChange={e => set('providerId', e.target.value.replace(/\D/g, ''))} />
        <input className="in" placeholder="Code SMS (facultatif)" aria-label="Code" value={f.code} onChange={e => set('code', e.target.value)} /></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn" disabled={busy || !f.phone || !f.service} onClick={find}>Rechercher chez SMSPVA</button><button className="btn p" disabled={busy || !f.target || !f.phone || !f.service || f.country.length !== 2} onClick={assign}>Attribuer à l’utilisateur</button></div>
      {note && <p role="status" style={{ margin: 0 }}>{note}</p>}</div>
    {error && <p className="err" role="alert">{error}</p>}
    {data && !data.configured && <div className="card err" role="alert"><b>SMSPVA n’est pas configuré</b> : renseignez la variable SMSPVA_API_KEY (le module reste inactif sans clé).</div>}
    <div className="card"><h3 style={{ marginTop: 0 }}>Compte SMSPVA</h3>
      {loading ? <p className="mut">Chargement…</p> : a ? <div className="kv"><div>Compte <b>{a.name}</b></div><div>Solde <b>{a.balance}</b> <span className="mut">(USD)</span></div><div>Karma <b>{a.karma}</b></div><div className="mut">Marge appliquée : +{(data.markupBps / 100).toLocaleString('fr-FR')} % (SMSPVA_MARKUP_BPS)</div></div>
        : <p className="err" role="alert">Impossible de lire le compte SMSPVA : vérifiez la variable SMSPVA_API_KEY et la connexion au service.</p>}</div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Commandes chez nous</h3><div className="kv">{Object.keys(ST).map(k => <div key={k}>{ST[k]} <b>{counts[k] ?? 0}</b></div>)}</div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Dernières commandes</h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Date</th><th>Utilisateur</th><th>Type</th><th>Service</th><th>Pays</th><th>Statut</th><th>Prix</th><th>Coût SMSPVA</th><th>Détail</th><th></th></tr></thead><tbody>
      {(data?.recent ?? []).map((r: any) => <tr key={r.id}><td>{r.requestedAt ? day(new Date(r.requestedAt).toISOString()) : '—'}</td><td>{r.email || r.merchantId.slice(0, 8) + '…'}</td><td>{r.kind === 'reuse' ? 'Rachat' : r.kind === 'assigned' ? 'Attribuée' : 'Achat'}</td><td>{r.service}</td><td>{r.country}</td><td>{ST[r.status] ?? r.status}</td><td>{usd(r.chargeUsd)}</td><td>{r.providerPrice ?? '—'}</td><td>{r.error ?? ''}</td><td>{OPEN.includes(r.status) && r.kind !== 'assigned' && <button className="btn sm" onClick={() => refund(r.id)}>Rembourser</button>}</td></tr>)}
      {!data?.recent?.length && !loading && <tr><td colSpan={10} className="mut">Aucune commande pour le moment.</td></tr>}</tbody></table></div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Commandes d’activation en cours chez SMSPVA <span className="mut">· {data?.providerOrders?.length ?? 0}</span></h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>N°</th><th>Service</th><th>Pays</th><th>Numéro</th><th>Statut</th><th>Expire dans</th><th></th></tr></thead><tbody>
      {(data?.providerOrders ?? []).map((o: any) => <tr key={o.orderId}><td>{o.orderId}</td><td>{o.service ?? '—'}</td><td>{o.country ?? o.countryCode}</td><td>{o.countryCode}{o.phoneNumber}</td><td>{o.status ?? '—'}</td><td>{o.orderExpireIn != null ? `${Math.floor(o.orderExpireIn / 60)} min` : '—'}</td><td><button className="btn sm" onClick={() => { fill(o); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Préremplir</button></td></tr>)}
      {!data?.providerOrders?.length && !loading && <tr><td colSpan={7} className="mut">Aucune commande en cours.</td></tr>}</tbody></table></div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Locations en cours chez SMSPVA <span className="mut">· {data?.rentals?.length ?? 0}</span></h3><div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>N°</th><th>Service</th><th>Pays</th><th>Numéro</th><th>Opérateur</th><th>Fin</th></tr></thead><tbody>
      {(data?.rentals ?? []).map((o: any) => <tr key={o.id}><td>{o.id}</td><td>{o.sname}</td><td>{o.cname}</td><td>{o.ccode}{o.pnumber}</td><td>{o.provider ?? '—'}</td><td>{o.until ? day(new Date(o.until * 1000).toISOString()) : '—'}</td></tr>)}
      {!data?.rentals?.length && !loading && <tr><td colSpan={6} className="mut">Aucune location en cours.</td></tr>}</tbody></table></div></div></div>;
}
