import './brandtype.css';
// Nom du site écrit lettre par lettre, chaque lettre dans sa couleur (animation en CSS seul, visible dès le premier affichage).
const COLORS = ['#2255E8', '#7C3AED', '#DB2777', '#EA580C', '#CA8A04', '#16A34A', '#0891B2', '#E11D48'];
export default function BrandType({ name = 'Coinvera' }: { name?: string }) {
  return <span className="brandtype" role="img" aria-label={name}>{Array.from(name).map((ch, i) =>
    <span key={i} aria-hidden="true" style={{ color: COLORS[i % COLORS.length], animationDelay: `${i * 0.11}s` }}>{ch === ' ' ? '\u00a0' : ch}</span>)}</span>;
}
