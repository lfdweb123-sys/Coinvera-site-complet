'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money } from '@/components/comms/Messaging';
export default function AdminHosting() {
  const d = useData('/api/admin/hosting'), confirm = useConfirm();
  const [f, setF] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [link, setLink] = useState<Record<string, string>>({});
  useEffect(() => { if (d.data && !f) { const s = d.data.settings; setF({ ...s, token: '', tlds: s.tlds.join(' '), notifyDays: s.notifyDays.join(' ') }); } }, [d.data, f]);
  if (!f) return <><PageHead title="Domaines et e-mail" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const num = (k: string, label: string, scale = 1) => <div><label htmlFor={k}>{label}</label><input id={k} className="in" type="number" step="any" value={f[k] === '' ? '' : f[k] / scale} onChange={x => set(k, x.target.value === '' ? '' : scale === 1 ? Number(x.target.value) : Math.round(Number(x.target.value) * scale))} /></div>;
  const box = (k: string, label: string) => <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={!!f[k]} onChange={x => set(k, x.target.checked)} /> <span>{label}</span></label>;
  const area = (k: string, label: string, ph: string) => <div><label htmlFor={k}>{label}</label><textarea id={k} className="in" rows={4} placeholder={ph} value={f[k]} onChange={x => set(k, x.target.value)} /></div>;
  const plan = (id: string) => f.plans.find((p: any) => p.itemId === id);
  const save = async () => {
    setE(''); setOk('');
    const b: any = {}; for (const k of ['on', 'authorized', 'token', 'paymentMethodId', 'marginBps', 'minMarginUsd', 'vatBps', 'plans', 'mailDns', 'mailSettings']) if (f[k] !== '' || k === 'mailDns' || k === 'mailSettings') b[k] = f[k];
    b.tlds = f.tlds.toLowerCase().split(/[\s,]+/).map((x: string) => x.replace(/^\./, '')).filter(Boolean); b.notifyDays = f.notifyDays.split(/[\s,]+/).filter(Boolean).map(Number);
    try { await api('/api/admin/hosting', { method: 'PUT', body: JSON.stringify(b) }); setOk('Réglages enregistrés.'); setF({ ...f, token: '' }); d.reload(); } catch (x) { setE(msg(x)); }
  };
  const act = async (body: any, title?: string) => { if (title && !(await confirm({ title, confirmLabel: 'Confirmer' }))) return; setE(''); setOk(''); try { await api('/api/admin/hosting', { method: 'POST', body: JSON.stringify(body) }); setOk('Fait.'); d.reload(); } catch (x) { setE(msg(x)); } };
  const x = d.data;
  return <div className="stack"><PageHead title="Domaines et e-mail" sub="Compte Hostinger, prix, offres et commandes." />
    <div className="mn-stats cb-stats"><Stat label="Domaines actifs" value={String(x.stats.domains)} /><Stat label="Offres e-mail actives" value={String(x.stats.plans)} /><Stat label="Marge encaissée" value={money(x.stats.margin)} /></div>
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Connexion</h2><p className="mut">{x.connection}</p>
      <p className="mut">Les conditions de Hostinger interdisent la revente sans leur accord écrit préalable. N’activez qu’après l’avoir reçu.</p>
      {box('authorized', 'J’ai l’accord écrit de Hostinger pour revendre domaines et e-mails.')}{box('on', 'Ouvrir le service aux clients')}
      <div><label htmlFor="tk">Jeton API</label><input id="tk" className="in" type="password" autoComplete="off" placeholder={x.hasToken ? 'Enregistré (laisser vide)' : ''} value={f.token} onChange={v => set('token', v.target.value)} /></div>
      <div><label htmlFor="pm">Moyen de paiement chez Hostinger</label><select id="pm" className="in" value={f.paymentMethodId} onChange={v => set('paymentMethodId', Number(v.target.value))}><option value={0}>Par défaut du compte</option>{x.methods.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
    </section>
    <section className="card cb-form"><h2>Prix</h2>
      <div className="cb-grid">{num('marginBps', 'Marge (%)', 100)}{num('minMarginUsd', 'Marge minimale ($)')}{num('vatBps', 'Taxe payée chez Hostinger (%)', 100)}</div>
      <div><label htmlFor="tld">Extensions proposées</label><input id="tld" className="in" value={f.tlds} onChange={v => set('tlds', v.target.value)} /></div>
      <div><label htmlFor="nd">Rappels avant expiration (jours)</label><input id="nd" className="in" value={f.notifyDays} onChange={v => set('notifyDays', v.target.value)} /></div>
    </section>
    <section className="card cb-form"><h2>Offres e-mail proposées</h2>
      <p className="mut">Sans aucune case cochée, toutes les offres du catalogue sont proposées.</p>
      {!x.catalog.length && <p className="mut">Les offres apparaissent ici après connexion.</p>}
      {x.catalog.map((c: any) => <div key={c.itemId} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={!!plan(c.itemId)} onChange={v => set('plans', v.target.checked ? [...f.plans, { itemId: c.itemId, label: 'E-mail professionnel' }] : f.plans.filter((p: any) => p.itemId !== c.itemId))} /> <span>{c.name} : {(c.cents / 100).toFixed(2)} $ puis {(c.renewCents / 100).toFixed(2)} $<br /><small className="mut">{c.itemId}</small></span></label>
        {plan(c.itemId) && <input className="in" aria-label="Nom affiché aux clients" value={plan(c.itemId).label} onChange={v => set('plans', f.plans.map((p: any) => (p.itemId === c.itemId ? { ...p, label: v.target.value } : p)))} />}
      </div>)}
      {area('mailDns', 'Enregistrements DNS des e-mails (valeurs officielles Hostinger déjà remplies, une ligne : type;nom;valeur;ttl)', 'MX;@;10 …;3600')}
      {area('mailSettings', 'Réglages IMAP et SMTP affichés aux clients (seulement s’ils sont confirmés)', '')}
      <button className="btn p" onClick={save}>Enregistrer</button>
    </section>
    <section className="card cb-form"><h2>Commandes</h2>
      {x.unlinked.map((p: any) => <div key={p.id}><b>Offre à rattacher : {p.domain}</b><select className="in" value={link[p.id] ?? ''} onChange={v => setLink({ ...link, [p.id]: v.target.value })}><option value="">Choisir la commande</option>{x.freeMailOrders.map((o: any) => <option key={o.id} value={o.id}>{o.domain || o.id} ({o.status})</option>)}</select><button className="btn sm" disabled={!link[p.id]} onClick={() => act({ action: 'link', id: p.id, mailOrderId: link[p.id] })}>Rattacher</button></div>)}
      {x.orders.map((o: any) => <div key={o.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, overflowWrap: 'anywhere' }}>
        <b>{o.domain}</b> · {o.kind} · {o.status}<br /><small className="mut">{new Date(o.createdAtMs).toLocaleString('fr-FR')} · vendu {money(o.priceUnits)} · coût {money(o.costUnits)} · {o.merchantId}{o.error ? ` · ${o.error}` : ''}</small>
        {['manual', 'waiting'].includes(o.status) && <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><button className="btn sm" onClick={() => act({ action: 'confirm', id: o.id }, 'Valider cette commande ?')}>Valider</button><button className="btn sm d" onClick={() => act({ action: 'refund', id: o.id }, 'Rembourser le client ?')}>Rembourser</button></div>}
      </div>)}
      {!x.orders.length && <p className="mut">Aucune commande.</p>}
    </section>
  </div>;
}
