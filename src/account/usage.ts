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
import { getDeviceId, getMeta, type TrainerDB } from '../db/db';
import { deviceStorage } from './device';
import { type AccountService, type UsageDay, usageId, type UsagePlatform } from './types';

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

export function readTally(dayNum: number, storage: Storage = deviceStorage()): Tally {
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

export function bumpTally(field: 'started' | 'finished' | 'minutes', now: number = Date.now(), storage: Storage = deviceStorage()): void {
  writeTally(now, storage, (t) => ({ ...t, [field]: t[field] + 1 }));
}

/** How far the tour got today: 1 the welcome screen, 2 the position, 3 the question answered (once the screen "Ten minutes a day", ADR-104), 4 signing in reached. */
export function setTourStep(step: number, now: number = Date.now(), storage: Storage = deviceStorage()): void {
  writeTally(now, storage, (t) => ({ ...t, tour: Math.max(t.tour ?? 0, step) }));
}

const FINISHED_KEY = 'ct.finished';

/** A daily session reached its end. Counted once per session, however often its summary is opened again. */
export function sessionFinished(sessionId: string, now: number = Date.now(), storage: Storage = deviceStorage()): void {
  try {
    if (storage.getItem(FINISHED_KEY) === sessionId) return;
    storage.setItem(FINISHED_KEY, sessionId);
  } catch {
    return;
  }
  bumpTally('finished', now, storage);
}

const SINCE_KEY = 'ct.since';
const SENT_PREFIX = 'ct.sent.';
/** How many days before today are still sent: a day spent offline is not lost. The server accepts eight. */
const BACK_DAYS = 7;

export interface UsageContext {
  /** The id the rows are written under: the account's, or the guest's anonymous one. */
  uid: string;
  guest: boolean;
  /** The anonymous id this device had before it signed in. */
  was?: string;
  now: number;
  installed: boolean;
  platform: UsagePlatform;
  v: string;
}

/** The first day this person was seen here: the first answer in the database, or the first day the device opened the app. It only ever moves earlier. */
async function sinceDay(db: TrainerDB, today: number, storage: Storage): Promise<number> {
  let since = today;
  try {
    const kept = Number(storage.getItem(SINCE_KEY));
    if (Number.isInteger(kept) && kept > 0) since = Math.min(since, kept);
  } catch {
    // Storage refused: counted from today each time.
  }
  const first = await db.attempts.orderBy('ts').first();
  if (first) since = Math.min(since, dayNumOf(first.ts, first.tzOffsetMin));
  try {
    storage.setItem(SINCE_KEY, String(since));
  } catch {
    // As above.
  }
  return since;
}

/** Today's row always, and each of the seven days before it that has anything in it. Derived afresh each time, so sending a row twice changes nothing. */
export async function usageDays(db: TrainerDB, ctx: UsageContext, storage: Storage = deviceStorage()): Promise<UsageDay[]> {
  const today = dayNumOf(ctx.now);
  const from = today - BACK_DAYS;
  const mine = await getDeviceId(db);
  const device = mine.replace(/-/g, '').slice(0, 8).toLowerCase();
  // A day either side of the window is read, since a row's own time zone decides its day.
  const after = (from - 1) * DAY_MS;
  const answers = new Map<number, number>();
  const steps = new Map<number, number>();
  for (const a of await db.attempts.where('ts').aboveOrEqual(after).toArray()) {
    if (a.deviceId !== mine || a.outcome === 'skipped') continue;
    const d = dayNumOf(a.ts, a.tzOffsetMin);
    answers.set(d, (answers.get(d) ?? 0) + 1);
  }
  for (const e of await db.lessonEvents.where('ts').aboveOrEqual(after).toArray()) {
    if (e.deviceId !== mine) continue;
    const d = dayNumOf(e.ts, e.tzOffsetMin);
    steps.set(d, (steps.get(d) ?? 0) + 1);
  }
  const since = await sinceDay(db, today, storage);
  const chesscom = !!(await getMeta<string>(db, 'chesscom.username'));
  const rows: UsageDay[] = [];
  for (let d = from; d <= today; d++) {
    const t = readTally(d, storage);
    const row: UsageDay = {
      uid: ctx.uid, dayNum: d, day: dayText(d), device, since: Math.min(since, d), guest: ctx.guest,
      ...(!ctx.guest && ctx.was && ctx.was !== ctx.uid ? { was: ctx.was } : {}),
      answers: answers.get(d) ?? 0, lessonSteps: steps.get(d) ?? 0, started: t.started, finished: t.finished, minutes: Math.min(t.minutes, 1440),
      ...(t.tour !== undefined ? { tour: t.tour } : {}),
      installed: ctx.installed, platform: ctx.platform, chesscom, v: ctx.v.slice(0, 40),
    };
    if (d === today || row.answers + row.lessonSteps + row.started + row.finished + row.minutes > 0 || row.tour !== undefined) rows.push(row);
  }
  return rows;
}

/**
 * Sends the rows that changed since they were last sent. Never throws and says nothing:
 * counting must not interrupt anything. A row the server refuses (a clock that is wrong) is
 * not sent again until it changes; with no connection, a failure that is not a refusal, or
 * no id to count under, it waits.
 * Returns how many rows were written.
 */
export async function sendUsage(db: TrainerDB, service: Pick<AccountService, 'countId' | 'writeUsage'>, ctx: Omit<UsageContext, 'uid'>, storage: Storage = deviceStorage()): Promise<number> {
  try {
    const uid = await service.countId();
    if (!uid) return 0;
    let written = 0;
    for (const row of await usageDays(db, { ...ctx, uid }, storage)) {
      const key = `${SENT_PREFIX}${usageId(row)}`;
      const now = JSON.stringify(row);
      if (storage.getItem(key) === now) continue;
      let ok = true;
      try {
        await service.writeUsage([row]);
        written++;
      } catch (e) {
        // Refused by the rules (a clock that is wrong): left until it changes. Anything else
        // (no connection, the service unavailable): it waits for the next time.
        ok = (e as { code?: string }).code === 'permission-denied' || /insufficient permissions/i.test((e as Error).message ?? '');
      }
      if (ok) storage.setItem(key, now);
    }
    // What was sent for days the server no longer accepts is forgotten.
    const today = dayNumOf(ctx.now);
    const old: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(SENT_PREFIX) && Number(k.split('_').at(-2)) < today - BACK_DAYS - 1) old.push(k);
    }
    for (const k of old) storage.removeItem(k);
    return written;
  } catch {
    return 0;
  }
}
