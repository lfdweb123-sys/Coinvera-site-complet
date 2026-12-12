import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { entryLabel, ENTRY_LABELS } from '@/lib/ledger-labels';
// Aucun code technique (card_done, card_reserve…) ne doit s'afficher à l'utilisateur.
describe('libellés des opérations', () => {
  it('chaque type écrit dans le registre a un libellé français', () => {
    const src = execSync(`grep -rhoE "postEntry\\([^)]*" lib app | grep -oE "'[a-z_]+_?[a-z]*'" | sort -u`, { cwd: process.cwd(), encoding: 'utf8' }).split('\n').filter(Boolean).map(s => s.replace(/'/g, ''));
    const types = src.filter(t => /^(card|scarab|smspva|numbers|proxnum|esim|payment|withdrawal|topup|fiat|admin|purchase|whatsapp)_?/.test(t) && !/^(card_reserved|esim_reserved|proxnum_reserved|scarab_reserved|admin_refund)$/.test(t));
    const missing = types.filter(t => !ENTRY_LABELS[t]); expect(missing).toEqual([]);
  });
  it('libellés demandés et repli lisible', () => {
    expect(entryLabel('card_done')).toBe('Carte virtuelle (paiement confirmé)'); expect(entryLabel('card_reserve')).toContain('réservé');
    expect(entryLabel('nouveau_type_inconnu')).toBe('Nouveau type inconnu'); expect(entryLabel('')).toBe('Opération');
  });
});
