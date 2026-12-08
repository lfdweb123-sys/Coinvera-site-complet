'use client';
import { useEffect, useState } from 'react';
import { api, msg, useData } from '@/lib/client';
// Active ou désactive chaque menu de la barre latérale des utilisateurs. Un menu désactivé disparaît de leur barre latérale et sa page affiche « Service momentanément indisponible ».
export default function AdminMenus() {
  const { data, error, loading, reload } = useData('/api/admin/menus'); const [off, setOff] = useState<string[]>([]), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setOff(data.disabled ?? []); }, [data]);
  const toggle = (h: string) => setOff(x => x.includes(h) ? x.filter(y => y !== h) : [...x, h]);
  const save = async () => { setBusy(true); setNote(''); try { await api('/api/admin/menus', { method: 'PUT', body: JSON.stringify({ disabled: off }) }); setNote('Enregistré : appliqué aux utilisateurs à leur prochain chargement de page.'); reload(); } catch (e) { setNote(msg(e)); } setBusy(false); };
  return <div className="stack" style={{ maxWidth: 720 }}><h1 style={{ margin: 0 }}>Menus utilisateur</h1>
    {error && <p className="err" role="alert">{error}</p>}
    <p className="mut" style={{ margin: 0 }}>Décochez un menu pour le désactiver : il disparaît de la barre latérale des utilisateurs et sa page indique que le service est indisponible. Vue d’ensemble, paramètres et support restent toujours actifs.</p>
    {loading && <p className="mut">Chargement…</p>}
    {data?.groups?.map((g: any) => <div key={g.title} className="card stack"><h3 style={{ margin: 0 }}>{g.title}</h3>
      {g.items.map((i: any) => <label key={i.href} style={{ display: 'flex', gap: 10, alignItems: 'center', opacity: i.locked ? 0.6 : 1 }}><input type="checkbox" checked={i.locked || !off.includes(i.href)} disabled={i.locked || busy} onChange={() => toggle(i.href)} /> {i.label}{i.locked && <span className="mut"> (toujours actif)</span>}</label>)}</div>)}
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn p" disabled={busy || !data} onClick={save}>Enregistrer</button>{note && <span role="status">{note}</span>}</div></div>;
}
