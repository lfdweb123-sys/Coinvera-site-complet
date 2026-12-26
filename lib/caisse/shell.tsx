import { CLink, Logo, ThemeSwitch } from './ui';
// En-tête et pied de page des pages de la caisse : tout reste sur la caisse.
export function CaisseHeader() {
  return <header className="cx-top"><div><CLink to="/" aria-label="La caisse, accueil"><Logo small /></CLink><div className="cx-grow" /><ThemeSwitch /><CLink to="/connexion" className="cx-btn sm g">Se connecter</CLink><CLink to="/inscription" className="cx-btn sm p">Créer ma caisse</CLink></div></header>;
}
/** `home` : préfixe des ancres de la page d'accueil (vide sur l'accueil lui-même). */
export function CaisseFooter({ home }: { home?: boolean }) {
  const A = ({ h, l }: { h: string; l: string }) => <li>{home ? <a href={h}>{l}</a> : <CLink to={'/' + h}>{l}</CLink>}</li>;
  return <footer className="cx-foot"><div className="cx-wrap"><div className="cx-cols">
    <div style={{ display: 'grid', gap: 14, alignContent: 'start', maxWidth: 340 }}><Logo /><p className="cx-mut cx-sm">Le moyen simple d’encaisser vos clients WhatsApp par mobile money, carte ou virement, et de garder vos ventes en ordre.</p></div>
    <div><h4>La caisse</h4><ul><A h="#pourquoi" l="Pourquoi La caisse" /><A h="#fonctions" l="Fonctions" /><A h="#tarifs" l="Tarifs" /><A h="#faq" l="Questions" /></ul>
      <h4 style={{ marginTop: 28 }}>Mon compte</h4><ul><li><CLink to="/connexion">Se connecter</CLink></li><li><CLink to="/inscription">Créer ma caisse</CLink></li></ul></div>
    <div><h4>Informations</h4><ul><li><CLink to="/conditions">Conditions d’utilisation</CLink></li><li><CLink to="/confidentialite">Confidentialité</CLink></li><li><CLink to="/contact">Contact</CLink></li></ul></div></div>
    <div className="cx-barx"><span>© {new Date().getFullYear()} Coinvera LLC. La caisse est un service Coinvera.</span><ThemeSwitch /></div></div></footer>;
}
export function CaisseDoc({ d }: { d: { title: string; updated: string; intro: string; sections: [string, string[]][] } }) {
  return <><CaisseHeader /><main className="cx-sec"><article className="cx-wrap" style={{ maxWidth: 780, display: 'grid', gap: 26 }}>
    <div><h1 style={{ fontSize: 32 }}>{d.title}</h1><p className="cx-mut cx-sm" style={{ marginTop: 6 }}>Dernière mise à jour : {d.updated}</p><p style={{ marginTop: 14 }}>{d.intro}</p></div>
    {d.sections.map(([h, ps], i) => <section key={h} id={'s' + i} style={{ display: 'grid', gap: 10 }}><h2 style={{ fontSize: 21 }}>{h}</h2>{ps.map((p, j) => <p key={j} className="cx-mut">{p}</p>)}</section>)}
  </article></main><CaisseFooter /></>;
}
