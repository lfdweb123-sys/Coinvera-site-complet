import { CLink, Logo } from '@/lib/caisse/ui';
export default function NotFound() {
  return <main className="cx-sec" style={{ minHeight: '80vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 14, textAlign: 'center', padding: 24 }}><Logo /><h1 style={{ fontSize: 30 }}>Page introuvable</h1><p className="cx-mut">Cette adresse n’existe pas.</p><CLink to="/" className="cx-btn p">Accueil</CLink></main>;
}
