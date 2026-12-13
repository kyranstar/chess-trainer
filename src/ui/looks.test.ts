import { describe, expect, it } from 'vitest';
import { contrast, LOOK_IDS, LOOKS, oklabDistance, resolveTokens } from './looks';

const modes = LOOK_IDS.flatMap((id) => (LOOKS[id].dark ? [[id, false], [id, true]] : [[id, false]]) as [typeof id, boolean][]);

describe('the three looks', () => {
  const base = Object.keys(resolveTokens('clubroom', false)).sort();

  it.each(modes)('%s (dark %s) sets every token', (id, dark) => {
    expect(Object.keys(resolveTokens(id, dark)).sort()).toEqual(base);
  });

  it.each(modes)('%s (dark %s): text reads at 4.5:1 or better', (id, dark) => {
    const t = resolveTokens(id, dark);
    for (const [fg, bg] of [['ink', 'paper'], ['ink', 'surface'], ['muted', 'paper'], ['muted', 'surface'], ['felt-ink', 'felt'], ['secondary-ink', 'secondary-bg']] as const) {
      expect(contrast(t[fg]!, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(modes)('%s (dark %s): the four meaning colours read on their own grounds (ADR-069)', (id, dark) => {
    const t = resolveTokens(id, dark);
    for (const [fg, bg] of [['streak-ink', 'streak-soft'], ['level-ink', 'level-soft'], ['course-ink', 'course-soft'], ['games-ink', 'games-soft'], ['games-on', 'games'], ['streak-mark', 'streak']] as const) {
      expect(contrast(t[fg]!, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    // A number in a meaning colour on a white card, and the filled day against the card.
    for (const fg of ['streak-ink', 'level-ink', 'course-ink', 'games-ink'] as const) expect(contrast(t[fg]!, t.surface!), `${fg} on surface`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.streak!, t.surface!), 'streak on surface').toBeGreaterThanOrEqual(1.9);
  });

  it.each(modes)('%s (dark %s): text and marks set on a filled colour read at 4.5:1 or better', (id, dark) => {
    const t = resolveTokens(id, dark);
    // The danger button and the error strip; the W and L marks on games; the grade marks.
    for (const [fg, bg] of [['flag-on', 'flag'], ['ch-on', 'ch-a'], ['ch-on', 'ch-bad'], ['surface', 'good'], ['surface', 'you'], ['surface', 'flag']] as const) {
      expect(contrast(t[fg]!, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(modes)('%s (dark %s): the move chips and the main colour stay apart', (id, dark) => {
    const t = resolveTokens(id, dark);
    const keys = ['you', 'game', 'best', 'other', 'felt'];
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) expect(oklabDistance(t[keys[i]!]!, t[keys[j]!]!), `${keys[i]} vs ${keys[j]}`).toBeGreaterThanOrEqual(0.07);
    }
  });

  it('Night is always dark; Studio follows the system', () => {
    expect(resolveTokens('night', false)).toEqual(resolveTokens('night', true));
    expect(resolveTokens('studio', true).paper).not.toBe(resolveTokens('studio', false).paper);
  });

  it('contrast is the WCAG ratio', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});
