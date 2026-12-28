import { Check } from 'lucide-react';
import { Header, Footer } from '@/components/Site';
import PageHero from '@/components/PageHero';
import CtaLink from '@/components/Cta';
import { SeoBlock, Related } from '@/components/SeoBlock';
// Gabarit commun des pages produit publiques : titre unique, cartes, étapes, points clés, FAQ visible, visuel décrit, données structurées et liens internes.
export type Product = { path: string; description: string; v?: number; eyebrow: string; title: string; sub: string; blocks: [any, string, string][]; stepsTitle: string; steps: [string, string][]; pointsTitle: string; points: string[]; faq: [string, string][]; cta: { title: string; text: string; href: string; label: string }; extra?: React.ReactNode };
export default function ProductPage(p: Product) {
  return <><Header /><PageHero v={p.v ?? 1} eyebrow={p.eyebrow} title={p.title} sub={p.sub} />
    <main><section className="sec"><div className="wrap"><div className="g3">{p.blocks.map(([I, t, d]) => <div className="card feat" key={t}><div className="ic"><I size={22} aria-hidden /></div><h2 style={{ fontSize: 22 }}>{t}</h2><p>{d}</p></div>)}</div></div></section>
      <section className="sec soft"><div className="wrap"><div className="stt c"><span className="ey">Comment ça marche</span><h2>{p.stepsTitle}</h2></div>
        <div className="g4">{p.steps.map(([t, d], i) => <div className="step" key={t}><i>{i + 1}</i><h3>{t}</h3><p className="mut" style={{ margin: 0 }}>{d}</p></div>)}</div></div></section>
      {p.extra}
      <section className="sec"><div className="wrap" style={{ maxWidth: 820 }}><div className="stt c"><span className="ey">À savoir</span><h2>{p.pointsTitle}</h2></div>
        <ul className="ck">{p.points.map(x => <li key={x}><Check size={18} aria-hidden /><span>{x}</span></li>)}</ul></div></section>
      <section className="sec soft"><div className="wrap" style={{ maxWidth: 820 }}><div className="stt c"><span className="ey">Questions fréquentes</span><h2>Vos questions, <em>nos réponses</em></h2></div>
        {p.faq.map(([q, a]) => <details className="faq" key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
      <SeoBlock path={p.path} faq={p.faq} description={p.description} />
      <section className="sec"><div className="wrap"><div className="cta"><h2 style={{ color: '#fff' }}>{p.cta.title}</h2><p style={{ margin: '14px auto 24px', maxWidth: 520 }}>{p.cta.text}</p>
        <CtaLink className="btn w lg" guest={['/register', 'Créer mon compte']} user={[p.cta.href, p.cta.label]} /></div></div></section></main><Related path={p.path} /><Footer /></>;
}
