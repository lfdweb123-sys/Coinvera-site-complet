// Bloc « développeurs » des pages publiques de messagerie : texte, exemple de code et lien vers la documentation.
import Link from 'next/link';
export default function Dev({ title, intro, code, note }: { title: string; intro: string; code: string; note: string }) {
  return <section className="sec"><div className="wrap" style={{ maxWidth: 820 }}><div className="stt c"><span className="ey">Développeurs</span><h2>{title}</h2></div>
    <p>{intro}</p><pre style={{ background: '#0B1226', color: '#E6ECFF', borderRadius: 14, padding: 18, overflowX: 'auto', fontSize: 13 }}><code>{code}</code></pre>
    <p className="mut">{note} <Link href="/docs">Lire la documentation</Link></p></div></section>;
}
