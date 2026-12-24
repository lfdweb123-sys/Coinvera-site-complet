import { describe, expect, it } from 'vitest';
import { GET } from '@/app/caisse/sw/route';
import { readFileSync } from 'node:fs';

describe('service workers', () => {
  it('celui de la caisse est un script valide', async () => { const code = await GET().text(); expect(() => new Function(code)).not.toThrow(); });
  it('celui de Coinvera aussi', () => { expect(() => new Function(readFileSync('public/sw.js', 'utf8'))).not.toThrow(); });
});
