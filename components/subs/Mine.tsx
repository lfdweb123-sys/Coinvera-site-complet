'use client';
import { useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { Empty, PageHead } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, newId } from '@/components/comms/Messaging';
import { useConfirm } from '@/components/Confirm';

export const SUB_STATUS: Record<string, [string, string]> = { pending: ['warn', 'En attente'], processing: ['info', 'En préparation'], active: ['ok', 'Actif'], expired: ['bad', 'Expiré'], failed: ['bad', 'Échoué'], refunded: ['info', 'Remboursé'], revoked: ['bad', 'Révoqué'] };
export const SubState = ({ s }: { s: string }) => { const [c, t] = SUB_STATUS[s] ?? ['info', s]; return <span className={'badge ' + c}>{t}</span>; };

function Line({ k, v }: { k: string; v: string }) {
  const [ok, setOk] = useState(false);
  return <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><span>{k} : <b style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{v}</b></span><button className="btn sm" onClick={() => { navigator.clipboard.writeText(v); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copié' : 'Copier'}</button></div>;
}
function Item({ s, reload }: { s: any; reload: () => void }) {
  const confirm = useConfirm();
  const [acc, setAcc] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [months, setMonths] = useState(s.months || 1);
  const post = (body: object) => api(`/api/subs/${encodeURIComponent(s.id)}`, { method: 'POST', body: JSON.stringify(body) });
  const run = async (f: () => Promise<void>) => { setE(''); setOk(''); setBusy(true); try { await f(); } catch (x) { setE(msg(x)); } setBusy(false); };
  const show = () => run(async () => setAcc(await post({ action: 'access' })));
  const password = () => run(async () => { if (!(await confirm({ title: 'Nouveau mot de passe ?', message: 'L’ancien ne fonctionnera plus.', confirmLabel: 'Changer' }))) return; await post({ action: 'password' }); setAcc(await post({ action: 'access' })); setOk('Mot de passe changé.'); });
  const renew = () => run(async () => {
    const m = s.kind === 'vpn' ? months : undefined, q = await post({ action: 'quote', months: m });
    if (!(await confirm({ title: 'Renouveler ?', message: `${money(q.priceUnits)} seront pris sur votre solde.`, confirmLabel: 'Payer' }))) return;
    await post({ action: 'renew', months: m, requestId: newId(), maxUnits: q.priceUnits }); setOk('Demande de renouvellement enregistrée.'); reload();
  });
  const line = (p: any) => (typeof p === 'string' ? p : [p.ip ?? p.host, p.port, p.username, p.password].filter(Boolean).join(':') || JSON.stringify(p));
  return <article style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'grid', gap: 6 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b>{s.title}</b><SubState s={s.status} /></div>
    <small className="mut">Payé {money(s.priceUnits)}{s.expiresAt ? ` · expire le ${new Date(s.expiresAt).toLocaleDateString('fr-FR')}` : ''}</small>
    <Err m={e} />{ok && <p className="okm" role="status">{ok}</p>}
    {acc?.kind === 'vpn' && <div style={{ display: 'grid', gap: 6 }}><Line k="Identifiant" v={acc.username} /><Line k="Mot de passe" v={acc.password} /><a className="btn sm" href={acc.appUrl} target="_blank" rel="noopener noreferrer">Télécharger l’application</a>{acc.guide && <p className="mut" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{acc.guide}</p>}</div>}
    {acc?.kind === 'ip' && <div style={{ display: 'grid', gap: 6 }}>{Object.entries(acc.ports ?? {}).map(([k, v]) => <small key={k} className="mut">Port {k} : {String(v)}</small>)}{acc.proxies.map((p: any, i: number) => <Line key={i} k="Accès" v={line(p)} />)}</div>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {s.status === 'active' && <button className="btn sm p" disabled={busy} onClick={show}>Voir les accès</button>}
      {s.status === 'active' && s.kind === 'vpn' && <button className="btn sm" disabled={busy} onClick={password}>Mot de passe</button>}
      {s.kind === 'vpn' && ['active', 'expired'].includes(s.status) && <select className="in" style={{ width: 110 }} aria-label="Durée" value={months} onChange={x => setMonths(Number(x.target.value))}>{[1, 3, 6, 12].map(m => <option key={m} value={m}>{m} mois</option>)}</select>}
      {(s.status === 'active' || (s.kind === 'vpn' && s.status === 'expired')) && <button className="btn sm" disabled={busy} onClick={renew}>Renouveler</button>}
    </div>
  </article>;
}
export default function MySubs() {
  const d = useData('/api/subs'), items: any[] = d.data?.items ?? [];
  return <div className="stack"><PageHead title="Mes abonnements" sub="VPN et IP fixes." />
    <section className="card cb-form"><Err m={d.error} />{!items.length && !d.loading && <Empty title="Aucun abonnement" />}{items.map(s => <Item key={s.id} s={s} reload={d.reload} />)}</section></div>;
}
