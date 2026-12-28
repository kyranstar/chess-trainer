import { describe, expect, it } from 'vitest';
import { difficultyToday, practiceOffset } from './difficulty';

describe('daily practice difficulty', () => {
  it('preserves the puzzle target of saved sessions, including those without a setting', () => {
    expect(practiceOffset(undefined)).toBe(0);
    expect(practiceOffset('ferry')).toBe(0);
    expect(practiceOffset('bridge')).toBe(100);
  });

  it('keeps a harder target only on the date it was chosen', () => {
    const saved = { route: 'bridge', date: '2026-12-14' };
    expect(difficultyToday(saved, '2026-12-14')).toBe('bridge');
    expect(difficultyToday(saved, '2026-12-15')).toBe('ferry');
    expect(difficultyToday('bridge', '2026-12-14')).toBe('ferry');
    expect(difficultyToday(undefined, '2026-12-14')).toBe('ferry');
  });
});
