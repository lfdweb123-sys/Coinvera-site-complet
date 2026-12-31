'use client';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { api, downloadFile, msg, useData } from '@/lib/client';
import { PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { useConfirm } from '@/components/Confirm';
import { money } from '@/components/comms/Messaging';
import { StatusBadge } from '@/components/formation/Status';
import { STATUS } from '@/lib/formation/status';
import { docSlots } from '@/lib/formation/forms';

export default function AdminDossier() {
  const id = decodeURIComponent(useParams<{ id: string }>().id), url = `/api/admin/formation/${encodeURIComponent(id)}`;
  const [k, setK] = useState(0);
  const d = useData(`${url}?k=${k}`), confirm = useConfirm();
  const [f, setF] = useState({ to: '', note: '', providerId: '', providerRef: '', refund: '', text: '' }), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  if (!d.data) return <><PageHead title="Dossier" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const o = d.data.order, form = d.data.form;
  const run = async (fn: () => Promise<unknown>, done = '') => { setE(''); setOk(''); setBusy(true); try { await fn(); setOk(done); setK(k + 1); } catch (x) { setE(msg(x)); } setBusy(false); };
  const post = (body: object) => api(url, { method: 'POST', body: JSON.stringify(body) });
  const units = () => (f.refund === '' ? undefined : Math.round(Number(f.refund) * 1e6));
  const change = () => run(async () => {
    if (!(await confirm({ title: 'Changer le statut ?', message: STATUS[f.to][1], confirmLabel: 'Changer', danger: f.to === 'rejected' }))) return;
    await post({ action: 'status', to: f.to, ...(f.note ? { note: f.note } : {}), ...(f.providerId ? { providerId: f.providerId } : {}), ...(f.providerRef ? { providerRef: f.providerRef } : {}), ...(f.to === 'rejected' && units() !== undefined ? { refundUnits: units() } : {}) });
    setF({ ...f, to: '', note: '', refund: '' });
  });
  const refund = () => run(async () => { if (!(await confirm({ title: 'Rembourser ?', message: o.money === 'reserved' ? 'Le montant entier revient au client.' : 'Ce que le prestataire a déjà encaissé reste à votre charge.', confirmLabel: 'Rembourser', danger: true }))) return; await post({ action: 'refund', ...(units() !== undefined ? { refundUnits: units() } : {}) }); });
  const put = (file?: File) => file && run(() => { const body = new FormData(); body.set('file', file); return api(url, { method: 'POST', body }); }, 'Document déposé.');
  const slots = docSlots(form, o.data);
  const answer = (x: any, v: string) => x.options?.find((y: string[]) => y[0] === v)?.[1] ?? v;
  return <div className="stack"><PageHead title={o.name || 'Dossier'} sub={`${o.country} · ${o.title}`} />
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><StatusBadge s={o.status} /><small className="mut" style={{ overflowWrap: 'anywhere' }}>{d.data.user} · {o.totalEur} € · {money(o.paidUnits)} · dont coût {money(o.costUnits)}</small></div>
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Traitement</h2>
      <div className="cb-grid">
        <div><label htmlFor="prov">Prestataire</label><select id="prov" className="in" value={f.providerId || o.providerId} onChange={x => setF({ ...f, providerId: x.target.value })}><option value="">Choisir…</option>{d.data.providers.map((p: any) => <option key={p.id} value={p.id}>{p.name} ({p.costEur} €)</option>)}</select></div>
        <div><label htmlFor="ref">Référence de la commande prestataire</label><input id="ref" className="in" maxLength={100} placeholder={o.providerRef} value={f.providerRef} onChange={x => setF({ ...f, providerRef: x.target.value })} /></div>
        <div><label htmlFor="to">Nouveau statut</label><select id="to" className="in" value={f.to} onChange={x => setF({ ...f, to: x.target.value })}><option value="">Choisir…</option>{d.data.next.map((s: string) => <option key={s} value={s}>{STATUS[s][1]}</option>)}</select></div>
        <div><label htmlFor="note">Note visible par le client</label><input id="note" className="in" maxLength={500} value={f.note} onChange={x => setF({ ...f, note: x.target.value })} /></div>
        <div><label htmlFor="rf">Montant à rembourser ($)</label><input id="rf" className="in" type="number" min="0" step="any" value={f.refund} onChange={x => setF({ ...f, refund: x.target.value })} /></div>
      </div>
      <small className="mut">Le client est débité définitivement quand le dossier passe à « Transmis au prestataire ». Vérifiez les informations et les pièces avant.</small>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn p" disabled={busy || !f.to} onClick={change}>Valider</button>{o.paidUnits > 0 && !['refunded', ...(o.money === 'released' ? [o.status] : [])].includes(o.status) && <button className="btn d" disabled={busy} onClick={refund}>Rembourser</button>}</div>
    </section>
    <section className="card cb-form"><h2>Informations</h2>
      <button className="btn sm" onClick={() => run(() => downloadFile(`${url}?recap=1`))}>Télécharger le dossier</button>
      {form.company.filter((x: any) => o.data.company[x.key]).map((x: any) => <div key={x.key}><small className="mut">{x.label}</small><br /><span style={{ overflowWrap: 'anywhere' }}>{answer(x, o.data.company[x.key])}</span></div>)}
      {o.data.people.map((p: any, i: number) => <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'grid', gap: 4 }}><b>Personne {i + 1} · {[p.director && form.directorLabel, p.shareholder && `${form.shareholderLabel} ${p.percent} %`].filter(Boolean).join(', ')}</b>
        {(p.kind === 'company' ? form.corporate : form.person).filter((x: any) => p.data[x.key]).map((x: any) => <div key={x.key}><small className="mut">{x.label}</small> : <span style={{ overflowWrap: 'anywhere' }}>{answer(x, p.data[x.key])}</span></div>)}</div>)}
    </section>
    <section className="card cb-form"><h2>Pièces</h2>
      {o.files.map((x: any) => <div key={x.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><small style={{ overflowWrap: 'anywhere' }}>{x.by === 'admin' ? 'Document final' : slots.find(s => s.key === x.key)?.label ?? x.key} : {x.name}</small><button className="btn sm" onClick={() => run(() => downloadFile(`${url}?file=${x.id}`))}>Télécharger</button></div>)}
      <label htmlFor="final">Déposer un document final (PDF, JPG ou PNG)</label><input id="final" className="in" type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={x => { put(x.target.files?.[0]); x.target.value = ''; }} />
    </section>
    <section className="card cb-form"><h2>Messages</h2>
      {o.messages.map((m: any, i: number) => <div key={i}><small className="mut">{m.from === 'admin' ? 'Coinvera' : 'Client'} · {new Date(m.at).toLocaleString('fr-FR')}</small><div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div></div>)}
      <textarea className="in" rows={3} maxLength={2000} aria-label="Message au client" value={f.text} onChange={x => setF({ ...f, text: x.target.value })} />
      <button className="btn" disabled={busy || !f.text.trim()} onClick={() => run(async () => { await post({ action: 'message', text: f.text }); setF({ ...f, text: '' }); })}>Envoyer</button>
    </section>
    <section className="card cb-form"><h2>Historique</h2>{o.history.map((h: any, i: number) => <div key={i}><small className="mut">{new Date(h.at).toLocaleString('fr-FR')} · {h.by === 'admin' ? 'Coinvera' : 'Client'}</small> {STATUS[h.status]?.[1] ?? h.status}{h.note ? ` : ${h.note}` : ''}</div>)}</section>
  </div>;
}
