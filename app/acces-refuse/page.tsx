export const metadata = { title: 'Accès refusé', robots: { index: false, follow: false } };
export default function Refuse() {
  return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
    <div style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: 32, marginBottom: 12 }}>Accès refusé</h1>
      <p className="mut" style={{ fontSize: 17, lineHeight: 1.6 }}>Une activité inhabituelle a été détectée depuis votre connexion. Par sécurité, l’accès à Coinvera est suspendu pour cette adresse.</p>
      <p className="mut" style={{ fontSize: 15, lineHeight: 1.6 }}>Si vous pensez qu’il s’agit d’une erreur, contactez le support en expliquant précisément ce que vous faisiez. Un administrateur examinera votre demande.</p>
    </div>
  </main>;
}
