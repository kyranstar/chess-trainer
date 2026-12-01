import { describe, expect, it } from 'vitest';
import { bumpTally, dayNumOf, dayText, readTally, setTourStep } from './usage';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
  };
}
const DAY = 86_400_000;
/** Noon UTC on 30 November 2026. */
const NOON = Date.UTC(2026, 10, 30, 12);

describe('the day a count belongs to', () => {
  it('is the person\'s local day, as whole days since 1970', () => {
    expect(dayNumOf(NOON, 0)).toBe(Math.floor(NOON / DAY));
    // 23:30 UTC is already the next day at UTC+1 and still the same day at UTC-8.
    const late = Date.UTC(2026, 10, 30, 23, 30);
    expect(dayNumOf(late, 60)).toBe(dayNumOf(NOON, 0) + 1);
    expect(dayNumOf(late, -480)).toBe(dayNumOf(NOON, 0));
  });
  it('is written as a date', () => {
    expect(dayText(dayNumOf(NOON, 0))).toBe('2026-11-30');
    expect(dayText(dayNumOf(Date.UTC(2026, 10, 30, 23, 30), 60))).toBe('2026-12-01');
  });
});

describe('the tally a device keeps of its day', () => {
  it('starts empty and counts sessions and minutes', () => {
    const s = memoryStorage();
    const day = dayNumOf(NOON);
    expect(readTally(day, s)).toEqual({ started: 0, finished: 0, minutes: 0 });
    bumpTally('started', NOON, s);
    bumpTally('minutes', NOON, s);
    bumpTally('minutes', NOON + 60_000, s);
    bumpTally('finished', NOON + 120_000, s);
    expect(readTally(day, s)).toEqual({ started: 1, finished: 1, minutes: 2 });
  });
  it('keeps each day apart and drops tallies older than eight days', () => {
    const s = memoryStorage();
    bumpTally('started', NOON - 9 * DAY, s);
    bumpTally('started', NOON - 2 * DAY, s);
    bumpTally('started', NOON, s);
    expect(readTally(dayNumOf(NOON - 2 * DAY), s).started).toBe(1);
    expect(readTally(dayNumOf(NOON), s).started).toBe(1);
    expect(s.getItem(`ct.tally.${dayNumOf(NOON - 9 * DAY)}`)).toBeNull();
  });
  it('keeps the furthest step of the tour', () => {
    const s = memoryStorage();
    setTourStep(2, NOON, s);
    setTourStep(4, NOON, s);
    setTourStep(3, NOON, s);
    expect(readTally(dayNumOf(NOON), s).tour).toBe(4);
  });
  it('never throws where storage refuses', () => {
    const s = memoryStorage();
    s.setItem = () => {
      throw new Error('refused');
    };
    expect(() => bumpTally('started', NOON, s)).not.toThrow();
    expect(() => setTourStep(2, NOON, s)).not.toThrow();
    expect(readTally(dayNumOf(NOON), s)).toEqual({ started: 0, finished: 0, minutes: 0 });
  });
});
