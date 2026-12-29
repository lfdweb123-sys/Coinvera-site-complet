'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
import { PageHead, Stat } from '@/components/Bits';
import { Err } from '@/components/Wizard';
import { money, State } from '@/components/comms/Messaging';
export default function AdminComms() {
  const d = useData('/api/admin/comms');
  const [f, setF] = useState<any>(null), [e, setE] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [wa, setWa] = useState({ email: '', number: '' }), [cc, setCc] = useState('');
  useEffect(() => { if (d.data && !f) setF({ ...d.data.settings, twilioToken: '', clicksendKey: '' }); }, [d.data, f]);
  if (!f) return <><PageHead title="SMS et messagerie" />{d.error && <p className="err" role="alert">{d.error}</p>}</>;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const txt = (k: string, label: string, type = 'text', ph = '') => <div><label htmlFor={k}>{label}</label><input id={k} className="in" type={type} autoComplete="off" placeholder={ph} value={f[k] ?? ''} onChange={x => set(k, x.target.value)} /></div>;
  const num = (k: string, label: string, scale = 1) => <div><label htmlFor={k}>{label}</label><input id={k} className="in" type="number" step="any" value={f[k] === '' ? '' : f[k] / scale} onChange={x => set(k, x.target.value === '' ? '' : scale === 1 ? Number(x.target.value) : Math.round(Number(x.target.value) * scale))} /></div>;
  const box = (k: string, label: string) => <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={!!f[k]} onChange={x => set(k, x.target.checked)} /> <span>{label}</span></label>;
  const save = async () => {
    setE(''); setOk(''); setBusy(true);
    const b: any = {}; for (const k of ['twilioOn', 'twilioSid', 'twilioToken', 'defaultSender', 'clicksendOn', 'clicksendUser', 'clicksendKey', 'clicksendAuthorized', 'marginBps', 'minMarginUsd', 'numberMarginBps', 'waSessionUsd', 'waTemplateUsd', 'graceDays', 'complianceEmail', 'mmsUsd', 'waAppId', 'waConfigId', 'waSolutionId', 'countryRules']) if (f[k] !== '') b[k] = f[k]; else if (['twilioSid', 'defaultSender', 'clicksendUser', 'complianceEmail', 'waAppId', 'waConfigId', 'waSolutionId'].includes(k)) b[k] = '';
    try { const r = await api('/api/admin/comms', { method: 'PUT', body: JSON.stringify(b) }); setOk(r.warning || 'Réglages enregistrés. L’état de la connexion est affiché ci-dessous.'); setF({ ...f, twilioToken: '', clicksendKey: '' }); d.reload(); } catch (x) { setE(msg(x)); }
    setBusy(false);
  };
  const assign = async () => { setE(''); setOk(''); try { const r = await api('/api/admin/comms', { method: 'POST', body: JSON.stringify(wa) }); setOk(`Numéro WhatsApp attribué. Dans la console Twilio, l’adresse de réception de cet expéditeur doit être : ${r.inboundUrl}`); d.reload(); } catch (x) { setE(msg(x)); } };
  const s = d.data?.stats, bal = d.data?.balances ?? {};
  return <div className="stack"><PageHead title="SMS et messagerie" sub="Comptes fournisseurs, prix, numéros et messages." />
    {s && <div className="mn-stats cb-stats"><Stat label="Numéros actifs" value={String(s.numbers)} /><Stat label="SMS envoyés" value={String(s.sent)} /><Stat label="Reçus" value={String(s.received)} /><Stat label="Échecs" value={String(s.failed)} /><Stat label="Marge sur les messages" value={money(s.margin)} /></div>}
    <Err m={e || d.error} />{ok && <p className="okm" role="status">{ok}</p>}
    <section className="card cb-form"><h2>Twilio (SMS et WhatsApp)</h2>
      {bal.twilio && <p className="mut">Solde : {bal.twilio}</p>}
      {box('twilioOn', 'Activer')}
      <div className="cb-grid">{txt('twilioSid', 'Account SID')}{txt('twilioToken', 'Auth token', 'password', d.data?.hasTwilioToken ? 'Enregistré (laisser vide)' : '')}{txt('defaultSender', 'Expéditeur SMS par défaut', 'text', '+1…')}</div>
    </section>
    <section className="card cb-form"><h2>ClickSend (SMS)</h2>
      <p className="mut">Les conditions de ClickSend interdisent la revente sans un compte revendeur accordé par leur support. N’activez qu’après leur accord écrit.</p>
      {bal.clicksend && <p className="mut">Solde : {bal.clicksend}</p>}
      {box('clicksendAuthorized', 'J’ai l’autorisation écrite de ClickSend de revendre leurs services.')}
      {box('clicksendOn', 'Activer')}
      <div className="cb-grid">{txt('clicksendUser', 'Nom d’utilisateur API')}{txt('clicksendKey', 'Clé API', 'password', d.data?.hasClicksendKey ? 'Enregistrée (laisser vide)' : '')}</div>
    </section>
    <section className="card cb-form"><h2>Prix</h2>
      <div><label htmlFor="ce">E-mail de contact pour les dossiers de justificatifs (facultatif, sinon celui du client)</label><input id="ce" className="in" type="email" value={f.complianceEmail ?? ''} onChange={x => set('complianceEmail', x.target.value)} /></div>
      <div className="cb-grid">{num('marginBps', 'Marge messages (%)', 100)}{num('minMarginUsd', 'Marge minimale par message ($)')}{num('numberMarginBps', 'Marge numéros (%)', 100)}{num('waSessionUsd', 'Coût d’un WhatsApp libre ($)')}{num('waTemplateUsd', 'Coût d’un WhatsApp avec modèle ($)')}{num('graceDays', 'Délai avant résiliation d’un impayé (jours)')}{num('mmsUsd', 'Coût d’un MMS Twilio ($, 0 = fermé)')}</div>
      <p className="mut">Le tarif des MMS n’est pas fourni par l’API Twilio : reportez celui de leur grille. ClickSend donne le sien automatiquement.</p>
      <p className="mut">WhatsApp reste fermé tant que ses coûts sont à 0 : reportez ceux de la grille tarifaire Twilio, frais Meta compris.</p>
      <button className="btn p" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </section>
    <section className="card cb-form"><h2>Règles par pays</h2>
      <p className="mut">Marge propre, fournisseur imposé ou envoi fermé. Sans règle, le moins cher est choisi avec la marge générale.</p>
      {Object.entries(f.countryRules ?? {}).map(([cc, r]: [string, any]) => <div key={cc} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <b>{cc}</b>
        <input className="in" style={{ width: 110 }} type="number" aria-label={`Marge ${cc} (%)`} placeholder="Marge %" value={r.marginBps ? r.marginBps / 100 : ''} onChange={x => set('countryRules', { ...f.countryRules, [cc]: { ...r, marginBps: x.target.value ? Math.max(100, Math.round(Number(x.target.value) * 100)) : undefined } })} />
        <select className="in" style={{ width: 150 }} aria-label={`Fournisseur ${cc}`} value={r.provider ?? ''} onChange={x => set('countryRules', { ...f.countryRules, [cc]: { ...r, provider: x.target.value } })}><option value="">Au moins cher</option><option value="twilio">Twilio</option><option value="clicksend">ClickSend</option></select>
        <label style={{ display: 'flex', gap: 6, margin: 0 }}><input type="checkbox" checked={!!r.off} onChange={x => set('countryRules', { ...f.countryRules, [cc]: { ...r, off: x.target.checked } })} /> Fermé</label>
        <button className="btn sm" onClick={() => { const { [cc]: _gone, ...rest } = f.countryRules; set('countryRules', rest); }}>Retirer</button></div>)}
      <div style={{ display: 'flex', gap: 8 }}><input className="in" style={{ width: 110 }} aria-label="Code pays" placeholder="FR" maxLength={2} value={cc} onChange={x => setCc(x.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} /><button className="btn" disabled={cc.length !== 2} onClick={() => { set('countryRules', { ...f.countryRules, [cc]: f.countryRules?.[cc] ?? {} }); setCc(''); }}>Ajouter</button></div>
      <button className="btn p" disabled={busy} onClick={save}>Enregistrer</button>
    </section>
    <section className="card cb-form"><h2>Connexion WhatsApp par les clients</h2>
      <p className="mut">À faire une seule fois : inscription « Tech Provider » chez Meta et Twilio (entreprise vérifiée, application Meta approuvée). Ensuite chaque client relie son numéro lui-même.</p>
      <div className="cb-grid">{txt('waAppId', 'Meta App ID')}{txt('waConfigId', 'Configuration ID (Embedded Signup)')}{txt('waSolutionId', 'Partner Solution ID')}</div>
      <button className="btn p" disabled={busy} onClick={save}>Enregistrer</button>
    </section>
    <section className="card cb-form"><h2>Statistiques</h2>
      {([['Par fournisseur', d.data?.byProvider], ['Par pays', d.data?.byCountry]] as const).map(([title, g]) => <div key={title}><b>{title}</b>
        {Object.entries(g ?? {}).map(([k, v]: [string, any]) => <p key={k} style={{ margin: '4px 0' }}>{k} · {v.sent} envois · {v.failed} échecs · {money(v.revenue)} encaissés · marge {money(v.margin)}</p>)}
        {!Object.keys(g ?? {}).length && <p className="mut">Aucun.</p>}</div>)}
    </section>
    <section className="card cb-form"><h2>Notifications reçues</h2>
      {d.data?.events.map((x: any) => <p key={x.id} style={{ margin: 0, overflowWrap: 'anywhere' }}><small>{new Date(x.createdAtMs).toLocaleString('fr-FR')} · {x.provider} · {x.kind} · {x.status}{x.error ? ` · erreur ${x.error}` : ''} · {x.ref}</small></p>)}
      {!d.data?.events.length && <p className="mut">Aucune.</p>}
    </section>
    <section className="card cb-form"><h2>Attribuer un expéditeur WhatsApp</h2>
      <p className="mut">Le numéro doit d’abord être approuvé par WhatsApp dans la console Twilio.</p>
      <div className="cb-grid"><div><label htmlFor="we">E-mail de l’utilisateur</label><input id="we" className="in" type="email" value={wa.email} onChange={x => setWa({ ...wa, email: x.target.value })} /></div>
        <div><label htmlFor="wn">Numéro</label><input id="wn" className="in" inputMode="tel" value={wa.number} onChange={x => setWa({ ...wa, number: x.target.value })} /></div></div>
      <button className="btn" disabled={!wa.email || !wa.number} onClick={assign}>Attribuer</button>
    </section>
    <section className="card cb-form"><h2>Numéros achetés</h2>
      {d.data?.numbers.map((n: any) => <p key={n.id} style={{ margin: 0, overflowWrap: 'anywhere' }}><b>{n.number}</b> · {n.provider} · {n.status}{n.whatsapp ? ' · WhatsApp' : ''}<br /><small className="mut">{n.merchantId}</small></p>)}
      {!d.data?.numbers.length && <p className="mut">Aucun.</p>}
    </section>
    <section className="card cb-form"><h2>Derniers messages</h2>
      {d.data?.messages.map((m: any) => <p key={m.id} style={{ margin: 0, borderTop: '1px solid var(--line)', paddingTop: 8, overflowWrap: 'anywhere' }}>{m.dir === 'in' ? 'Reçu' : 'Envoyé'} · {m.channel} · {m.provider} · {m.from || 'auto'} → {m.to} <State s={m.status} /><br /><small className="mut">{new Date(m.createdAtMs).toLocaleString('fr-FR')} · {m.merchantId}{m.error ? ` · erreur ${m.error}` : ''}</small></p>)}
      {!d.data?.messages.length && <p className="mut">Aucun.</p>}
    </section>
  </div>;
}
