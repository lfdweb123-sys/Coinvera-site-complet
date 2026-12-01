import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllDrafts, clearDraft, loadDraft, saveDraft } from '@/lib/draft';
const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), get length() { return mem.size; }, key: (i: number) => [...mem.keys()][i] ?? null, ...{} }, configurable: true });
// Object.keys(localStorage) doit lister les clés : on expose aussi chaque clé comme propriété.
beforeEach(() => mem.clear());
const A = ['first_name', 'city'];
describe('brouillons', () => {
  it('enregistre puis relit seulement les champs autorisés', () => { saveDraft('k', A, { first_name: 'Ada', city: 'Cotonou', id_front_image: 'data:xxx', n: 3 }, 2); expect(loadDraft('k', A)).toEqual({ values: { first_name: 'Ada', city: 'Cotonou' }, step: 2 }); expect(mem.get('cv_draft:k')).not.toContain('data:xxx'); });
  it('expire après 24 h', () => { saveDraft('k', A, { city: 'X' }, 0, 1000); expect(loadDraft('k', A, 1000 + 24 * 3_600_000 + 1)).toBeNull(); expect(mem.size).toBe(0); });
  it('supprime à l’envoi', () => { saveDraft('k', A, { city: 'X' }, 0); clearDraft('k'); expect(loadDraft('k', A)).toBeNull(); });
  it('données corrompues : ignorées', () => { mem.set('cv_draft:k', '{oups'); expect(loadDraft('k', A)).toBeNull(); });
});
