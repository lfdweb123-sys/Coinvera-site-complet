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
/** Explique pourquoi le message WhatsApp automatique n'est pas parti. */
export const WA_WHY: Record<string, string> = { off: 'L’envoi automatique est désactivé dans les paramètres.', phone: 'Le numéro du client n’est pas reconnu.', funds: 'Le solde de votre portefeuille ne couvre pas le message.', limit: 'La limite d’envois est atteinte, réessayez plus tard.', error: 'WhatsApp est momentanément indisponible.' };
