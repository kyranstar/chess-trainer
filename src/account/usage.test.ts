import { afterEach, describe, expect, it } from 'vitest';
import { deleteDb, getDeviceId, openDb, recordAttempt, recordLessonEvent, setMeta, type TrainerDB } from '../db/db';
import type { AttemptDraft } from '../db/types';
import type { AccountService, UsageDay } from './types';
import { bumpTally, dayNumOf, dayText, readTally, sendUsage, sessionFinished, setTourStep, type UsageContext, usageDays } from './usage';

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

describe('a session finished', () => {
  it('is counted once, however often the finished session is looked at again', () => {
    const s = memoryStorage();
    sessionFinished('s1', NOON, s);
    sessionFinished('s1', NOON + 5_000, s);
    sessionFinished('s2', NOON + 10_000, s);
    sessionFinished('s2', NOON + 15_000, s);
    expect(readTally(dayNumOf(NOON), s).finished).toBe(2);
  });
});

describe('the rows a device sends', () => {
  const names: string[] = [];
  function fresh(): TrainerDB {
    const name = `usage-${names.length}-${Math.random().toString(36).slice(2)}`;
    names.push(name);
    return openDb(name);
  }
  afterEach(async () => {
    for (const n of names.splice(0)) await deleteDb(n);
  });
  // Local day of NOON, as the device counts it (UTC+13 is already the next day).
  const TODAY = dayNumOf(NOON);
  const draft = (id: string, ts: number, over: Partial<AttemptDraft> = {}): AttemptDraft => ({
    sessionId: null, context: 'practice', exerciseId: `lichess:${id}`, exerciseKind: 'puzzle', contentVersion: 'lichess-core@1',
    conceptId: 'tactics.double-attack', themes: [], rating: 1000, ts, elapsedMs: 1, firstMove: 'e2e4',
    played: ['e2e4'], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false, ...over,
  });
  const ctx = (over: Partial<UsageContext> = {}): UsageContext => ({ uid: 'u1', guest: true, now: NOON, installed: false, platform: 'ios', v: '0.1.0', ...over });
  /** A stand-in for the account service that keeps what it was sent. */
  function service(opts: { id?: string | null; refuse?: boolean } = {}) {
    const sent: UsageDay[] = [];
    const svc = {
      countId: async () => (opts.id === undefined ? 'u1' : opts.id),
      writeUsage: async (rows: UsageDay[]) => {
        if (opts.refuse) throw new Error('Missing or insufficient permissions.');
        sent.push(...rows);
      },
    } as unknown as AccountService;
    return { svc, sent };
  }

  it('today\'s row exists with nothing answered, and an empty day before it does not', async () => {
    const rows = await usageDays(fresh(), ctx(), memoryStorage());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ uid: 'u1', dayNum: TODAY, day: dayText(TODAY), answers: 0, lessonSteps: 0, started: 0, finished: 0, minutes: 0, guest: true });
  });

  it('answers and lesson steps are counted by local day', async () => {
    const db = fresh();
    // 23:59 and 00:01 either side of midnight, in the device's own time zone.
    const midnight = new Date(2026, 10, 30, 0, 0, 0).getTime();
    await recordAttempt(db, draft('a', midnight - 60_000));
    await recordAttempt(db, draft('b', midnight + 60_000));
    await recordAttempt(db, draft('c', midnight + 120_000));
    await recordLessonEvent(db, { ts: midnight + 180_000, conceptId: 'c', lessonId: 'l', url: null, type: 'local-started' });
    const now = midnight + 3_600_000;
    const rows = await usageDays(db, ctx({ now }), memoryStorage());
    expect(rows.map((r) => [r.dayNum - dayNumOf(now), r.answers, r.lessonSteps])).toEqual([[-1, 1, 0], [0, 2, 1]]);
  });

  it('only what this database\'s own device recorded is counted, and a skipped position is not an answer', async () => {
    const db = fresh();
    await recordAttempt(db, draft('mine', NOON - 1000));
    await recordAttempt(db, draft('skipped', NOON - 900, { outcome: 'skipped' }));
    const other = await recordAttempt(db, draft('theirs', NOON - 800));
    await db.attempts.update(other.uuid, { deviceId: 'another-device' });
    const [row] = await usageDays(db, ctx(), memoryStorage());
    expect(row!.answers).toBe(1);
    expect(row!.device).toBe((await getDeviceId(db)).replace(/-/g, '').slice(0, 8));
    expect(row!.device).toMatch(/^[0-9a-f]{8}$/);
  });

  it('days older than a week are not sent', async () => {
    const db = fresh();
    await recordAttempt(db, draft('old', NOON - 9 * DAY));
    await recordAttempt(db, draft('recent', NOON - 7 * DAY));
    const rows = await usageDays(db, ctx(), memoryStorage());
    expect(rows.map((r) => r.dayNum - TODAY)).toEqual([-7, 0]);
  });

  it('sessions, minutes and the tour step come from the device\'s tally', async () => {
    const s = memoryStorage();
    bumpTally('started', NOON, s);
    sessionFinished('s1', NOON, s);
    bumpTally('minutes', NOON, s);
    setTourStep(4, NOON, s);
    const [row] = await usageDays(fresh(), ctx(), s);
    expect(row).toMatchObject({ started: 1, finished: 1, minutes: 1, tour: 4 });
  });

  it('since is the first day the person practised here, or the first day the device was seen, and never moves later', async () => {
    const s = memoryStorage();
    const db = fresh();
    expect((await usageDays(db, ctx({ now: NOON - 3 * DAY }), s))[0]!.since).toBe(TODAY - 3);
    expect((await usageDays(db, ctx(), s))[0]!.since).toBe(TODAY - 3);
    // History from before counting began (the owner's phone): the first answer is the first day.
    const old = fresh();
    await recordAttempt(old, draft('long-ago', NOON - 20 * DAY));
    await recordAttempt(old, draft('yesterday', NOON - DAY));
    const rows = await usageDays(old, ctx(), memoryStorage());
    expect(rows.map((r) => r.since)).toEqual([TODAY - 20, TODAY - 20]);
  });

  it('an account\'s rows name the anonymous id the device had; a guest\'s do not', async () => {
    const db = fresh();
    expect((await usageDays(db, ctx({ guest: false, was: 'anon-1' }), memoryStorage()))[0]).toMatchObject({ guest: false, was: 'anon-1' });
    expect('was' in (await usageDays(db, ctx({ guest: true, was: 'anon-1' }), memoryStorage()))[0]!).toBe(false);
    expect('was' in (await usageDays(db, ctx({ uid: 'anon-1', guest: false, was: 'anon-1' }), memoryStorage()))[0]!).toBe(false);
  });

  it('says whether a Chess.com name is linked, never the name', async () => {
    const db = fresh();
    await setMeta(db, 'chesscom.username', 'somebody');
    const [row] = await usageDays(db, ctx(), memoryStorage());
    expect(row!.chesscom).toBe(true);
    expect(JSON.stringify(row)).not.toContain('somebody');
  });

  it('holds exactly the fields the server rules list', async () => {
    const s = memoryStorage();
    setTourStep(2, NOON, s);
    const [row] = await usageDays(fresh(), ctx({ guest: false, was: 'anon-1' }), s);
    expect(Object.keys(row!).sort()).toEqual(['answers', 'chesscom', 'day', 'dayNum', 'device', 'finished', 'guest', 'installed', 'lessonSteps', 'minutes', 'platform', 'since', 'started', 'tour', 'uid', 'v', 'was'].sort());
  });

  it('a row is sent once, again when it has changed, and not when nothing changed', async () => {
    const db = fresh();
    const s = memoryStorage();
    const { svc, sent } = service();
    expect(await sendUsage(db, svc, ctx(), s)).toBe(1);
    expect(await sendUsage(db, svc, ctx(), s)).toBe(0);
    await recordAttempt(db, draft('a', NOON - 1000));
    expect(await sendUsage(db, svc, ctx(), s)).toBe(1);
    expect(sent.map((r) => r.answers)).toEqual([0, 1]);
  });

  it('a row the server refuses is not sent again until it changes, and nothing is thrown', async () => {
    const db = fresh();
    const s = memoryStorage();
    const refusing = service({ refuse: true });
    expect(await sendUsage(db, refusing.svc, ctx(), s)).toBe(0);
    const { svc, sent } = service();
    expect(await sendUsage(db, svc, ctx(), s)).toBe(0);
    expect(sent).toEqual([]);
    await recordAttempt(db, draft('a', NOON - 1000));
    expect(await sendUsage(db, svc, ctx(), s)).toBe(1);
  });

  it('with no id to count under, nothing is sent and the row waits', async () => {
    const db = fresh();
    const s = memoryStorage();
    expect(await sendUsage(db, service({ id: null }).svc, ctx(), s)).toBe(0);
    const { svc, sent } = service();
    expect(await sendUsage(db, svc, ctx(), s)).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it('a clock a year ahead or a change of time zone gives no negative count and no day twice', async () => {
    const db = fresh();
    const s = memoryStorage();
    await recordAttempt(db, draft('a', NOON - 1000));
    // The same moment read in two time zones: one row per day number, never two for one.
    const there = await usageDays(db, ctx({ now: NOON }), s);
    const days = there.map((r) => r.dayNum);
    expect(new Set(days).size).toBe(days.length);
    // A clock a year ahead: today's row only (the answer is older than a week), since not after the day.
    const ahead = await usageDays(db, ctx({ now: NOON + 365 * DAY }), s);
    expect(ahead).toHaveLength(1);
    for (const r of [...there, ...ahead]) {
      expect(r.since).toBeLessThanOrEqual(r.dayNum);
      for (const n of [r.answers, r.lessonSteps, r.started, r.finished, r.minutes]) expect(n).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('where the browser refuses storage altogether (the review of ADR-066)', () => {
  it('nothing here throws when reading localStorage itself throws', () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    try {
      expect(() => setTourStep(1)).not.toThrow();
      expect(() => bumpTally('started')).not.toThrow();
      expect(() => sessionFinished('s1')).not.toThrow();
      expect(readTally(dayNumOf(Date.now()))).toMatchObject({ started: expect.any(Number) });
    } finally {
      if (real) Object.defineProperty(globalThis, 'localStorage', real);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe('a row that could not be written', () => {
  const names: string[] = [];
  afterEach(async () => {
    for (const n of names.splice(0)) await deleteDb(n);
  });
  it('is tried again when the failure was not a refusal', async () => {
    const name = `usage-retry-${Math.random().toString(36).slice(2)}`;
    names.push(name);
    const db = openDb(name);
    const s = memoryStorage();
    let fail: unknown = Object.assign(new Error('unavailable'), { code: 'unavailable' });
    const sent: UsageDay[] = [];
    const svc = {
      countId: async () => 'u1',
      writeUsage: async (rows: UsageDay[]) => {
        if (fail) throw fail;
        sent.push(...rows);
      },
    } as unknown as AccountService;
    const ctx = { guest: true, now: NOON, installed: false, platform: 'ios' as const, v: '0.1.0' };
    expect(await sendUsage(db, svc, ctx, s)).toBe(0);
    fail = null;
    // Nothing changed in between: the row is still owed.
    expect(await sendUsage(db, svc, ctx, s)).toBe(1);
    // A refusal (the rules said no) is not tried again until the row changes.
    fail = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
    const other = memoryStorage();
    expect(await sendUsage(db, svc, ctx, other)).toBe(0);
    fail = null;
    expect(await sendUsage(db, svc, ctx, other)).toBe(0);
  });
});
