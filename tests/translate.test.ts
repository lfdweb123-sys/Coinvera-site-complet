import { describe, expect, it } from 'vitest';
import { choiceValue, cookieValue, detect, LANGS, PRIVATE, readChoice, T } from '@/lib/translate';
describe('traduction automatique', () => {
  it('détecte la première langue prise en charge', () => { expect(detect(['en-US', 'fr'])).toBe('en'); expect(detect(['xx', 'es-MX'])).toBe('es'); expect(detect(['in'])).toBe('id'); });
  it('français préféré = pas de popup', () => { expect(detect(['fr-FR', 'en'])).toBeNull(); expect(detect(['fr'])).toBeNull(); expect(detect([])).toBeNull(); expect(detect(undefined)).toBeNull(); expect(detect(['xx'])).toBeNull(); });
  it('chinois simplifié / traditionnel', () => { expect(detect(['zh-CN'])).toBe('zh-CN'); expect(detect(['zh'])).toBe('zh-CN'); expect(detect(['zh-TW'])).toBe('zh-TW'); expect(detect(['zh-HK'])).toBe('zh-TW'); expect(detect(['zh-Hant'])).toBe('zh-TW'); });
  it('choix mémorisé : accord permanent, refus valable 30 jours', () => {
    const now = 1_000_000_000_000; expect(readChoice(null, now)).toBeNull(); expect(readChoice(choiceValue('en', now - 400 * 86_400_000), now)).toEqual({ lang: 'en' });
    expect(readChoice(choiceValue('fr', now - 10 * 86_400_000), now)).toEqual({ declined: true }); expect(readChoice(choiceValue('fr', now - 31 * 86_400_000), now)).toBeNull(); expect(readChoice('xx|1', now)).toBeNull();
  });
  it('cookie du traducteur', () => { expect(cookieValue('pt')).toBe('/fr/pt'); });
  it('zones privées exclues', () => { for (const p of ['/dashboard', '/dashboard/cards', '/admin', '/login', '/register', '/forgot-password', '/verify-email', '/verification', '/pay/abc']) expect(PRIVATE.test(p)).toBe(true); for (const p of ['/', '/pricing', '/esim', '/proxnum', '/docs', '/dashboards-info']) expect(PRIVATE.test(p)).toBe(false); });
  it('textes complets dans chaque langue', () => { for (const l of LANGS) { const t = T[l]; for (const k of ['title', 'body', 'yes', 'no', 'orig', 'note', 'close'] as const) expect(t[k].length, `${l}.${k}`).toBeGreaterThan(1); expect(t.body).toContain('{l}'); } });
});
