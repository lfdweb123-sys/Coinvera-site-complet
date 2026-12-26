import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeEmail, simpleEmail } from '@/lib/mail';

const files = (d: string): string[] => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]);

describe('la caisse ne renvoie pas vers le site principal', () => {
  it('aucun lien dans ses pages', () => {
    for (const f of [...files('app/caisse'), ...files('lib/caisse')]) expect(readFileSync(f, 'utf8'), f).not.toMatch(/href=["'{`]+https:\/\/(www\.)?coinvera\.me/);
  });
  it('ni dans ses e-mails', () => {
    for (const html of [codeEmail({ name: 'Awa', code: '123456', purpose: 'reset', caisse: true }).html, simpleEmail({ title: 'Paiement reçu', caisse: true })]) {
      expect(hrefs(html).filter(h => !h.startsWith('https://caisse.coinvera.me/'))).toEqual([]);
      expect(html).not.toContain('L’équipe Coinvera');
    }
  });
});
