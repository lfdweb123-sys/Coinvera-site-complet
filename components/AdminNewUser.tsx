'use client';
import { useState } from 'react';
import { api, msg } from '@/lib/client';
import { Err, Modal } from '@/components/Wizard';

export default function AdminNewUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ fullName: '', email: '', company: '', phone: '' }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [res, setRes] = useState<any>(null);
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { setRes(await api('/api/admin/merchants', { method: 'POST', body: JSON.stringify(f) })); onDone(); } catch (x) { setErr(msg(x)); } setBusy(false); };
  const field = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <><label htmlFor={'nu-' + k}>{label}</label><input id={'nu-' + k} className="in" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...extra} /></>;
  const digits = f.phone.replace(/\D/g, '').replace(/^00/, '');
  const text = res ? `Bonjour ${f.fullName},\nVotre compte Coinvera est prêt.\nE-mail : ${res.email}\nMot de passe provisoire : ${res.password}\nConnexion : ${res.login}\nChangez le mot de passe dans Paramètres.` : '';
  return <Modal title="Ajouter un utilisateur" size="md" onClose={onClose}><div className="sbody">
    {res ? <><p className="okm" role="status">Compte créé. {res.mailed ? 'E-mail envoyé.' : 'L’e-mail n’a pas pu être envoyé.'}{res.whatsapp?.sent ? ' Message WhatsApp envoyé.' : ''}</p>
      {res.whatsapp && !res.whatsapp.sent && <p className="err" role="alert">WhatsApp automatique non envoyé : {res.whatsapp.error}</p>}
      <div className="kv"><div>E-mail <b>{res.email}</b></div><div>Mot de passe provisoire <b><code>{res.password}</code></b></div></div>
      <p className="mut" style={{ fontSize: 13 }}>Ce mot de passe ne sera plus affiché après fermeture.</p>
      <div className="btns">{digits && <a className="btn p" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Envoyer depuis mon WhatsApp</a>}<button className="btn" onClick={() => navigator.clipboard?.writeText(text)}>Copier</button><button className="btn" onClick={onClose}>Fermer</button></div></>
      : <form onSubmit={go}>{field('fullName', 'Nom complet', { required: true, minLength: 2 })}{field('email', 'Adresse e-mail', { type: 'email', required: true })}{field('company', 'Entreprise (facultatif)')}{field('phone', 'WhatsApp avec l’indicatif pays (facultatif)', { inputMode: 'tel', placeholder: '229 01 66 00 00 00' })}
        <Err m={err} /><button className="btn p" style={{ marginTop: 16 }} disabled={busy}>{busy ? 'Création…' : 'Créer et envoyer'}</button></form>}
  </div></Modal>;
}
