import { describe, expect, it } from 'vitest';
import { UPDATES, shouldTakeUpdate } from './updates';

const at = (over: Partial<Parameters<typeof shouldTakeUpdate>[0]> = {}) =>
  shouldTakeUpdate({ now: 10_000, shownAt: 0, visible: true, board: false, typing: false, ...over });

describe('taking a new version (ADR-094)', () => {
  it('takes it right after the app comes into view with nothing on the board', () => {
    expect(at()).toBe(true);
    expect(at({ now: UPDATES.FRESH_MS })).toBe(true);
  });
  it('leaves it to the Update now line later on', () => {
    expect(at({ now: UPDATES.FRESH_MS + 1 })).toBe(false);
  });
  it('never takes it with a board on screen, a box being typed in, or the app out of view', () => {
    expect(at({ board: true })).toBe(false);
    expect(at({ typing: true })).toBe(false);
    expect(at({ visible: false })).toBe(false);
  });
});

describe('the version on each answer (ADR-094)', () => {
  it('records the app version an answer was given in', async () => {
    const { deleteDb, openDb, recordAttempt } = await import('../db/db');
    const db = openDb('updates-version-test');
    try {
      const a = await recordAttempt(db, { sessionId: null, context: 'review', exerciseId: 'lichess:x', exerciseKind: 'puzzle', contentVersion: 'p@1', conceptId: null, themes: [], rating: null, ts: 10, elapsedMs: 1, firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false });
      expect(a.app).toBe(__APP_VERSION__);
      expect((await db.attempts.get(a.uuid))?.app).toBe(__APP_VERSION__);
    } finally {
      db.close();
      await deleteDb('updates-version-test');
    }
  });
});
