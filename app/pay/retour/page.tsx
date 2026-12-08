import type { Metadata } from 'next';
import Link from 'next/link';
// Page de retour après un paiement (URL à renseigner comme « URL de retour » dans le projet ScarabPay : https://www.coinvera.me/pay/retour).
// Volontairement générique : elle n'affirme jamais que le paiement est confirmé (seul le webhook signé, relu chez le prestataire, crédite le marchand) et n'affiche aucune donnée venant de l'URL.
export const metadata: Metadata = { title: 'Retour de paiement', robots: { index: false, follow: false } };
export default function PayReturn() {
  return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#F5F8FC', padding: 16, fontFamily: 'Inter, Arial, sans-serif', color: '#0B1220' }}>
    <div style={{ maxWidth: 460, width: '100%', background: '#fff', border: '1px solid #E5EAF2', borderRadius: 16, padding: 32, textAlign: 'center' }}>
      <div style={{ fontWeight: 800, fontSize: 22, marginBottom: 14 }}>Coinvera</div>
      <h1 style={{ fontSize: 22, margin: '0 0 10px' }}>Merci, nous avons bien reçu votre retour</h1>
      <p style={{ color: '#64748B', lineHeight: 1.6, margin: '0 0 20px' }}>Votre paiement est en cours de vérification sur le réseau. Il est confirmé automatiquement au bout de quelques instants, et le marchand en est informé. Vous pouvez fermer cette page.</p>
      <p style={{ color: '#64748B', lineHeight: 1.6, margin: '0 0 20px', fontSize: 14 }}>Un souci ? Écrivez-nous depuis la page de contact en indiquant la référence de votre commande.</p>
      <Link href="/contact" style={{ color: '#2563EB', fontWeight: 600 }}>Contacter le support</Link>
    </div>
  </main>;
}
