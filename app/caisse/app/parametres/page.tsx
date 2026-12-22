'use client';
import { useEffect, useState } from 'react';
import { Bell, Download, Lock } from 'lucide-react';
import { api, msg } from '@/lib/client';
import { useCaisse } from '@/lib/caisse/app';
import { CLink, ThemeSwitch, useBase } from '@/lib/caisse/ui';
import { Head } from '@/lib/caisse/bits';
import { WaOption } from '@/lib/caisse/waoption';
import { TwoFaCard } from '@/lib/caisse/twofa-card';
import { maskEmail, maskPhone } from '@/lib/caisse/mask';
type Prompt = Event & { prompt: () => Promise<void> };
const b64 = (v: string) => { const p = '='.repeat((4 - (v.length % 4)) % 4), r = atob((v + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
export default function Parametres() {
  const { me, reload, toast, verify } = useCaisse(), s = me.shop, base = useBase(); const [bf, setBf] = useState({ color: s.brandColor ?? '#0A9A6A', welcome: s.welcome ?? '' }), [f, setF] = useState({ name: s.name, phone: s.phone }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [push, setPush] = useState<'on' | 'off' | 'na'>('na'), [inst, setInst] = useState<Prompt | null>(null), [ios, setIos] = useState(false), [editPhone, setEditPhone] = useState(false);
  useEffect(() => { (async () => { try { if (!me.vapid || !('serviceWorker' in navigator) || !('PushManager' in window)) return setPush('na'); const r = await navigator.serviceWorker.getRegistration(base ? base + '/' : '/'); setPush((await r?.pushManager.getSubscription()) ? 'on' : 'off'); } catch { setPush('na'); } })(); setIos(/iphone|ipad/i.test(navigator.userAgent) && !(navigator as any).standalone);
    const h = (e: Event) => { e.preventDefault(); setInst(e as Prompt); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h); }, [me.vapid, base]);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/api/caisse/shop', { method: 'PUT', body: JSON.stringify(f) }); await reload(); setEditPhone(false); toast('Enregistré'); } catch (x) { setErr(msg(x)); } setBusy(false); };
  const saveBrand = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/api/caisse/shop', { method: 'PUT', body: JSON.stringify({ brandColor: bf.color, welcome: bf.welcome }) }); await reload(); toast('Catalogue personnalisé'); } catch (x) { setErr(msg(x)); } setBusy(false); };
  const enable = async () => { try { if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications refusées par le navigateur'); const reg = (await navigator.serviceWorker.getRegistration(base ? base + '/' : '/')) ?? await navigator.serviceWorker.register(base ? base + '/sw' : '/sw', { scope: base ? base + '/' : '/' }); await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(me.vapid!) }); await api('/api/caisse/push', { method: 'POST', body: JSON.stringify(sub.toJSON()) }); setPush('on'); toast('Notifications activées'); } catch (x) { toast(msg(x)); } };
  const disable = async () => { try { const reg = await navigator.serviceWorker.getRegistration(base ? base + '/' : '/'); const sub = await reg?.pushManager.getSubscription(); if (sub) { await api('/api/caisse/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); } setPush('off'); } catch (x) { toast(msg(x)); } };
  return <><Head title="Paramètres" />
    <div className="cx-grid2" style={{ alignItems: 'start' }}>
      <section className="cx-card"><h3 style={{ marginBottom: 14 }}>Ma boutique</h3><form className="cx-form" onSubmit={save}><label className="cx-lab">Nom de la boutique<input className="cx-in" required minLength={2} maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label><label className="cx-lab">Numéro WhatsApp<input className="cx-in" required inputMode="tel" disabled={!editPhone} value={editPhone ? f.phone : maskPhone(f.phone)} onChange={e => setF({ ...f, phone: e.target.value })} /></label>{!editPhone && <button type="button" className="cx-btn sm" onClick={() => setEditPhone(true)}>Modifier le numéro</button>}
        <label className="cx-lab">Adresse e-mail<input className="cx-in" value={maskEmail(me.email)} disabled /></label>{err && <div className="cx-err" role="alert">{err}</div>}<button className="cx-btn p" disabled={busy}>Enregistrer</button></form>
        {!me.emailVerified && <div className="cx-warnb" style={{ marginTop: 14 }}>E-mail non confirmé. <button className="cx-btn sm" onClick={verify}>Confirmer</button></div>}</section>
      <div style={{ display: 'grid', gap: 18 }}>
        <section className="cx-card" style={{ display: 'grid', gap: 12 }}><h3>Application et notifications</h3>
          {inst && <button className="cx-btn p" onClick={async () => { await inst.prompt(); setInst(null); }}><Download size={18} />Installer l’application</button>}
          {ios && <p className="cx-mut cx-sm">Sur iPhone : touchez Partager puis « Sur l’écran d’accueil ». Les notifications nécessitent iOS 16.4 ou plus et l’application installée.</p>}
          {push === 'na' ? <p className="cx-mut cx-sm">Les notifications push ne sont pas disponibles ici. Vous recevrez vos alertes de paiement par e-mail.</p> : push === 'on' ? <div className="cx-row" style={{ justifyContent: 'space-between' }}><span className="cx-okb" style={{ padding: '8px 12px' }}>Notifications activées</span><button className="cx-btn sm" onClick={disable}>Désactiver</button></div> : <button className="cx-btn" onClick={enable}><Bell size={18} />Activer les notifications de paiement</button>}</section>
        <TwoFaCard />
        <WaOption />
        <section className="cx-card" style={{ display: 'grid', gap: 12 }}><div className="cx-row" style={{ justifyContent: 'space-between' }}><h3>Catalogue à vos couleurs</h3>{!s.features.includes('brand') && <span className="cx-badge n"><Lock size={12} />Formule Business</span>}</div>
          {s.features.includes('brand') ? <form className="cx-form" onSubmit={saveBrand}><label className="cx-lab">Couleur de votre boutique<input type="color" className="cx-in" style={{ padding: 4, maxWidth: 120 }} value={bf.color} onChange={e => setBf({ ...bf, color: e.target.value })} /></label><label className="cx-lab">Message d’accueil<textarea className="cx-in" maxLength={200} value={bf.welcome} onChange={e => setBf({ ...bf, welcome: e.target.value })} placeholder="Ex. Livraison à Cotonou sous 24 h. Merci de votre confiance !" /></label><button className="cx-btn p" disabled={busy}>Enregistrer</button></form> : <><p className="cx-mut cx-sm">Votre couleur et un message d’accueil sur votre page boutique, pour une image de marque soignée.</p><div><CLink to="/app/abonnement" className="cx-btn">Voir la formule Business</CLink></div></>}</section>
        <section className="cx-card cx-row" style={{ justifyContent: 'space-between' }}><h3>Thème</h3><ThemeSwitch /></section></div></div></>;
}
