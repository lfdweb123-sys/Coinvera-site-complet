'use client';
import { Lock, X } from 'lucide-react';
export const Head = ({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) => <div className="cx-head"><div><h1>{title}</h1>{sub && <p className="cx-mut" style={{ marginTop: 6 }}>{sub}</p>}</div>{children && <div className="cx-row">{children}</div>}</div>;
export const OrderBadge = ({ s }: { s: string }) => s === 'paid' ? <span className="cx-badge">Payée</span> : s === 'cancelled' ? <span className="cx-badge n">Annulée</span> : <span className="cx-badge w">À payer</span>;
export function Sheet({ title, onClose, children, center }: { title: string; onClose: () => void; children: React.ReactNode; center?: boolean }) {
  return <div className={'cx-sheet' + (center ? ' c' : '')} onMouseDown={e => e.target === e.currentTarget && onClose()}><div role="dialog" aria-modal="true" aria-label={title}><div className="cx-row" style={{ justifyContent: 'space-between' }}><h3>{title}</h3><button className="cx-btn sm g" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>{children}</div></div>;
}
export const Empty = ({ text }: { text: string }) => <p className="cx-mut" style={{ padding: '18px 0', textAlign: 'center' }}>{text}</p>;
export const Skeleton = () => <div className="cx-card" style={{ display: 'grid', placeItems: 'center', padding: 40 }}><span className="cx-spin" role="status" aria-label="Chargement" /></div>;
export const LEDGER: Record<string, string> = { order_paid: 'Commande payée', withdraw: 'Retrait', withdraw_refund: 'Retrait remboursé', subscription: 'Abonnement', adjust: 'Ajustement', whatsapp: 'Message WhatsApp' };
/** Fonction d'une formule supérieure : message clair et accès direct à l'abonnement. */
export function Locked({ title, text, plan = 'Pro', to }: { title: string; text: string; plan?: string; to: React.ReactNode }) {
  return <div className="cx-card cx-lock"><span className="cx-ic"><Lock size={26} /></span><h3>{title}</h3><p className="cx-mut" style={{ maxWidth: 440 }}>{text}</p><span className="cx-badge">Formule {plan} et au-dessus</span>{to}</div>;
}
/** Explique en clair pourquoi le message WhatsApp automatique n'est pas parti, avec la réponse de WhatsApp. */
const WA_WHY: Record<string, string> = { off: 'L’option d’envoi automatique n’est pas cochée.', phone: 'Le numéro du client n’est pas reconnu.', funds: 'Le solde de votre portefeuille ne couvre pas le message.', limit: 'La limite d’envois est atteinte, réessayez plus tard.', config: 'WhatsApp n’est pas configuré sur le serveur (variables WHATSAPP_TOKEN et WHATSAPP_PHONE_NUMBER_ID).', error: 'WhatsApp a refusé le message.' };
const WA_META: Record<number, string> = { 10: 'Le compte Meta n’a pas l’autorisation d’envoyer des messages.', 100: 'Un réglage envoyé à Meta est invalide (vérifiez l’identifiant du numéro).', 190: 'Le jeton d’accès WhatsApp est expiré ou invalide.', 200: 'Meta refuse l’accès à l’API pour ce compte ou cette application : à lever dans le tableau de bord Meta.', 131026: 'Ce numéro ne peut pas recevoir de message WhatsApp.', 131030: 'Ce numéro n’est pas dans la liste des destinataires autorisés (numéro de test Meta).', 131042: 'Le moyen de paiement du compte WhatsApp Business pose problème.', 132000: 'Le nombre de variables ne correspond pas au modèle approuvé.', 132001: 'Le modèle de message n’existe pas ou n’est pas approuvé dans cette langue.', 133010: 'Le numéro expéditeur n’est pas enregistré chez Meta.' };
export function waWhy(w?: { reason?: string; detail?: string; code?: number } | null) {
  if (!w) return '';
  const base = (w.code && WA_META[w.code]) || WA_WHY[w.reason ?? 'error'] || WA_WHY.error;
  return w.reason === 'error' && w.detail ? `${base} Réponse de WhatsApp : ${w.detail}${w.code ? ` (code ${w.code})` : ''}` : base;
}
