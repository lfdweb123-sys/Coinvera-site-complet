'use client';
import { useState } from 'react';
import { Fingerprint } from 'lucide-react';
import { api, msg, useData } from '@/lib/client';
import { useConfirm } from '@/components/Confirm';
// Méthodes de connexion : désactiver (sans supprimer) ou réactiver Google, GitHub et le formulaire ; l'empreinte reste toujours disponible une fois enregistrée.
export default function LoginMethods() {
  const confirm = useConfirm();
  const d = useData('/api/auth/methods'), [busy, setBusy] = useState(''), [e, setE] = useState('');
  const toggle = async (method: string, enabled: boolean) => {
    if (!enabled && !(await confirm({ title: 'Désactiver cette méthode de connexion ?', message: 'La liaison est conservée : vous pourrez la réactiver ici.', confirmLabel: 'Désactiver' }))) return;
    setE(''); setBusy(method); try { await api('/api/auth/methods', { method: 'POST', body: JSON.stringify({ method, enabled }) }); d.reload(); } catch (x) { setE(msg(x)); } setBusy('');
  };
  const items: any[] = d.data?.methods ?? [], pk = d.data?.passkeys ?? 0;
  return <div className="card"><h3 style={{ fontSize: 19 }}>Méthodes de connexion</h3>
    <p className="mut" style={{ margin: '6px 0 12px' }}>Toutes mènent à ce même compte. Une méthode désactivée reste liée : vous pouvez la réactiver à tout moment. {pk > 0 ? 'Avec l’empreinte activée, vous pouvez ne garder que l’empreinte pour vous connecter.' : 'Activez l’empreinte pour pouvoir désactiver toutes les autres méthodes.'}</p>
    <ul className="ck" style={{ margin: 0 }}>
      {items.map(m => <li key={m.id} style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><span>{m.label}<br /><small className="mut">{!m.linked && m.enabled ? 'Non liée' : m.enabled ? 'Activée' : 'Désactivée (liaison conservée)'}</small></span>
        {(m.linked || !m.enabled) && <button type="button" className="btn sm" disabled={!!busy} onClick={() => toggle(m.id, !m.enabled)} aria-label={`${m.enabled ? 'Désactiver' : 'Réactiver'} ${m.label}`}>{busy === m.id ? '…' : m.enabled ? 'Désactiver' : 'Réactiver'}</button>}</li>)}
      <li style={{ justifyContent: 'space-between', gap: 10 }}><span><Fingerprint size={15} aria-hidden style={{ verticalAlign: -2, marginRight: 6 }} />Empreinte / visage<br /><small className="mut">{pk > 0 ? `${pk} appareil${pk > 1 ? 's' : ''} enregistré${pk > 1 ? 's' : ''}` : 'Non activée'}</small></span></li></ul>
    {e && <div className="err" role="alert" style={{ marginTop: 12 }}>{e}</div>}</div>;
}
