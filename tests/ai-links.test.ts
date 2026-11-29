import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Md } from '../components/CoinveraAI';
const html = (t: string) => renderToStaticMarkup(createElement(Md, { t }));
describe('liens du chat', () => {
  it('lien markdown externe : nouvel onglet sécurisé', () => { const h = html('Voir [la doc](https://docs.coinvera.me/api)'); expect(h).toContain('href="https://docs.coinvera.me/api"'); expect(h).toContain('rel="noreferrer noopener"'); expect(h).toContain('target="_blank"'); });
  it('lien markdown interne et page nue', () => { expect(html('[Tarifs](/pricing)')).toContain('href="/pricing"'); const h = html('Allez sur /dashboard/mes-cartes.'); expect(h).toContain('href="/dashboard/mes-cartes"'); expect(h).toContain('</a>.'); });
  it('url nue sans la ponctuation finale, et e-mail', () => { const h = html('Voir https://www.coinvera.me/cartes, merci. Écrivez à support@coinvera.me'); expect(h).toContain('href="https://www.coinvera.me/cartes"'); expect(h).toContain('</a>, merci'); expect(h).toContain('href="mailto:support@coinvera.me"'); });
  it('code qui est un chemin devient un lien', () => { expect(html('Ouvrez `/cartes`')).toContain('href="/cartes"'); });
  it('refuse javascript: et les chemins inconnus', () => { expect(html('[x](javascript:alert(1))')).not.toContain('href='); expect(html('[x](//evil.com)')).not.toContain('href="//evil.com"'); expect(html('et/ou /inconnu/page')).not.toContain('<a'); });
  it('jamais de HTML injecté', () => { expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img'); });
});
