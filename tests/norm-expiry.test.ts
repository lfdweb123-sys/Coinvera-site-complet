import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/firebase-admin', () => ({ db: {} }));
import { normExpiry } from '@/lib/cards/cards';
describe('normExpiry', () => {
  it('normalise', () => { expect(normExpiry('2029-05')).toBe('05/29'); expect(normExpiry('2029-05-31')).toBe('05/29'); expect(normExpiry('5/2029')).toBe('05/29'); expect(normExpiry('05/29')).toBe('05/29'); expect(normExpiry(null)).toBeNull(); expect(normExpiry('abc')).toBeNull(); });
});
