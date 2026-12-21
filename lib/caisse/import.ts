/** Lit une liste de produits collée (souvent copiée d'un message ou d'un catalogue WhatsApp) : « Robe wax - 15000 », « Sac ; 8 500 », « Chaussures 12000 FCFA », « • Montre : 25.000 ». Les lignes sans prix sont ignorées. */
export type Parsed = { name: string; price: number };
export function parseProducts(text: string): Parsed[] {
  const out: Parsed[] = [], seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s•·*\-–—>\d.)]*?(?=\p{L})/u, '').trim(); if (!line) continue;
    const m = line.match(/^(.*?)[\s:;,\-–—=|]*\b(\d[\d\s.,\u202f\u00a0]*)\s*(?:fcfa|f\s?cfa|cfa|xof|xaf|ngn|naira|₦|f)?\s*$/iu); if (!m) continue;
    const name = m[1].replace(/[\s:;,\-–—=|]+$/g, '').trim().slice(0, 80); const price = Number(m[2].replace(/[\s.,\u202f\u00a0]/g, ''));
    if (!name || /[<>\u0000-\u001f\u007f]/.test(name) || !Number.isInteger(price) || price <= 0 || price > 5_000_000) continue;
    const k = name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push({ name, price });
  }
  return out;
}
