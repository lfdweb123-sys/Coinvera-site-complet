import { describe, expect, it } from 'vitest';
import { ARTICLES, CATS, fillHelp, helpVars, slugOf } from '@/lib/help';
import { DEFAULTS } from '@/lib/settings';
const filled = fillHelp(ARTICLES, helpVars(DEFAULTS));
describe('centre d\'aide : intégrité du contenu', () => {
  it('couvre toutes les rubriques avec un contenu substantiel', () => {
    expect(ARTICLES.length).toBeGreaterThanOrEqual(100);
    const cats = CATS.map(([c]) => c); for (const c of cats) expect(ARTICLES.filter(a => a.cat === c).length, `rubrique vide : ${c}`).toBeGreaterThanOrEqual(5);
    for (const a of ARTICLES) expect(cats, `catégorie inconnue : ${a.cat}`).toContain(a.cat);
  });
  it('chaque question est unique et a un lien direct unique', () => {
    expect(new Set(ARTICLES.map(a => a.q)).size).toBe(ARTICLES.length); expect(new Set(ARTICLES.map(a => slugOf(a.q))).size).toBe(ARTICLES.length);
  });
  it('questions et réponses sont lisibles (ni vides, ni démesurées)', () => {
    for (const a of filled) { expect(a.q.length, a.q).toBeGreaterThan(8); expect(a.q.length, a.q).toBeLessThanOrEqual(130); expect(a.a.length, a.q).toBeGreaterThanOrEqual(40); expect(a.a.length, a.q).toBeLessThanOrEqual(1500); }
  });
  it('toutes les valeurs dynamiques sont remplacées par les vrais réglages', () => {
    for (const a of filled) { expect(a.a + a.q, a.q).not.toMatch(/\{\{|\}\}|—/); }
    const v = helpVars(DEFAULTS); expect(v.commission).toBe('3'); expect(v.processing).toBe('1,5'); expect(v.platform).toBe('1,5'); expect(v.activation).toBe(String(DEFAULTS.apiActivationUsd).replace('.', ','));
    expect(filled.find(a => a.q.startsWith('Quelles sont les commissions'))!.a).toContain('3 %');
  });
  it('une valeur absente ne laisse jamais d\'accolades visibles', () => {
    expect(fillHelp([{ cat: 'x', q: 'q', a: 'frais {{inconnu}} $' }], {})[0].a).toBe('frais — $');
  });
  it('l\'adresse de facturation Pro est celle confirmée par le support, même sans réglage', () => {
    expect(helpVars({}, '').billing).toBe('3401 N. Miami Ave. Ste 230, Miami, Florida 33127, United States');
    expect(filled.find(a => a.q.includes('adresse de facturation'))!.a).toContain('3401 N. Miami Ave. Ste 230');
  });
  it('ne nomme jamais les prestataires techniques et ne contient aucun reste de brouillon', () => {
    for (const a of filled) expect(a.q + ' ' + a.a, a.q).not.toMatch(/scarab|cryptoinfra|rivoner|bybit|feexpay|todo|lorem/i);
  });
  it('reste raisonnable pour l\'assistant IA (qui reçoit tout le contenu)', () => {
    const size = filled.reduce((n, a) => n + a.q.length + a.a.length + a.cat.length + 8, 0); expect(size).toBeLessThan(70_000);
  });
  it('slugOf : sans accents, sans ponctuation, stable', () => {
    expect(slugOf('Qu’est-ce que Coinvera ?')).toBe('qu-est-ce-que-coinvera'); expect(slugOf('Où trouver le hash de mon retrait ?')).toBe('ou-trouver-le-hash-de-mon-retrait');
  });
});
