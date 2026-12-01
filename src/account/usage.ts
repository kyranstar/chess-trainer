/**
 * Daily counts (ADR-066): what a device says of a day, for the owner's dashboard. One row
 * per person, device and local day, holding counts and a few facts about the device; never a
 * position, a move, a game, a Chess.com name or an address (`UsageDay` in types.ts, and the
 * server rules, list the fields).
 *
 * Answers and lesson steps are counted from the database. What the database cannot say of a
 * device (sessions, which merge across devices and carry no device id; minutes with the app
 * in front; how far the tour got) is kept as a small tally in the device's storage.
 */
const DAY_MS = 86_400_000;
const TALLY_PREFIX = 'ct.tally.';
const KEEP_DAYS = 8;

/** Whole days since 1970 in local time: the day a count belongs to. */
export function dayNumOf(ts: number, tzOffsetMin: number = -new Date(ts).getTimezoneOffset()): number {
  return Math.floor((ts + tzOffsetMin * 60_000) / DAY_MS);
}

/** 'YYYY-MM-DD' of a day number. */
export function dayText(dayNum: number): string {
  return new Date(dayNum * DAY_MS).toISOString().slice(0, 10);
}

export interface Tally { started: number; finished: number; minutes: number; tour?: number }

export function readTally(dayNum: number, storage: Storage = localStorage): Tally {
  try {
    const t = JSON.parse(storage.getItem(`${TALLY_PREFIX}${dayNum}`) ?? '{}') as Partial<Tally>;
    return { started: t.started ?? 0, finished: t.finished ?? 0, minutes: t.minutes ?? 0, ...(t.tour !== undefined ? { tour: t.tour } : {}) };
  } catch {
    return { started: 0, finished: 0, minutes: 0 };
  }
}

function writeTally(now: number, storage: Storage, change: (t: Tally) => Tally): void {
  try {
    const today = dayNumOf(now);
    storage.setItem(`${TALLY_PREFIX}${today}`, JSON.stringify(change(readTally(today, storage))));
    // Old days have been sent, or are too old to be accepted.
    const old: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(TALLY_PREFIX) && Number(k.slice(TALLY_PREFIX.length)) < today - KEEP_DAYS) old.push(k);
    }
    for (const k of old) storage.removeItem(k);
  } catch {
    // Storage refused: the day is counted without it.
  }
}

export function bumpTally(field: 'started' | 'finished' | 'minutes', now: number = Date.now(), storage: Storage = localStorage): void {
  writeTally(now, storage, (t) => ({ ...t, [field]: t[field] + 1 }));
}

/** How far the tour got today: 1 the welcome screen, 2 the position, 3 the day, 4 finished. */
export function setTourStep(step: number, now: number = Date.now(), storage: Storage = localStorage): void {
  writeTally(now, storage, (t) => ({ ...t, tour: Math.max(t.tour ?? 0, step) }));
}
