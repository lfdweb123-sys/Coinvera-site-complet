'use client';
import { api, msg } from '@/lib/client';
import { useCaisse } from './app';
/** Option d'envoi WhatsApp automatique : à cocher par le marchand, facturée à part sur le portefeuille, inactive tant qu'il n'y a pas d'argent. */
export function WaOption() {
  const { me, reload, toast } = useCaisse(), s = me.shop, p = me.waPrice;
  const funded = s.tester || (s.balance ?? 0) >= (p?.order ?? 1);
  const toggle = async (on: boolean) => { try { await api('/api/caisse/shop', { method: 'PUT', body: JSON.stringify({ waAuto: on }) }); await reload(); toast('Enregistré'); } catch (x) { toast(msg(x)); } };
  return <section className="cx-card" style={{ display: 'grid', gap: 12 }}><h3>Messages WhatsApp automatiques</h3>
    <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer' }}><input type="checkbox" checked={!!s.waAuto} onChange={e => toggle(e.target.checked)} style={{ width: 22, height: 22, flex: 'none', accentColor: 'var(--brand)' }} /><span>Envoyer automatiquement le lien de paiement et les relances sur le WhatsApp de mes clients</span></label>
    <p className="cx-mut cx-sm">{s.tester ? 'Gratuit sur ce compte de test.' : <>Option facturée à part de l’abonnement, sur votre portefeuille, par message livré{p ? <> : {p.order} {s.label} pour une vente, {p.reminder} {s.label} pour une relance</> : null}.</>}</p>
    {!s.waAuto ? <div className="cx-mut cx-sm">Option désactivée.</div> : funded ? <div className="cx-okb">Envoi automatique actif.</div> : <div className="cx-warnb">En attente : votre portefeuille est vide ou insuffisant. L’envoi s’activera dès que vous aurez assez d’argent.</div>}
  </section>;
}
