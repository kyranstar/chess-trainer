/**
 * The sums behind the admin page (ADR-066), from the daily count rows (`UsageDay`). Pure, so
 * every number on the page can be checked against a hand-made set of rows.
 *
 * A *person* is an account together with every anonymous id its rows name in `was` (the guest
 * that device was before it signed in), or a guest's anonymous id alone. Rows that share
 * person, day and device (the day a guest signs in, the same answers are sent under both
 * ids) give the larger of each number; a person's devices are then added.
 *
 * Days are whole local days since 1970 (`dayNum`). Everything is counts of people or of
 * positions; shares are left to the page, which always shows them beside their counts.
 */
import type { Profile, UsageDay, UsagePlatform } from './types';

export interface PersonDay {
  person: string; dayNum: number; guest: boolean;
  answers: number; lessonSteps: number; started: number; finished: number; minutes: number; tour?: number;
  installed: boolean; platform: UsagePlatform; chesscom: boolean; v: string;
}

export interface People {
  /** One entry per person and day, oldest first. */
  days: PersonDay[];
  /** The first day each person was seen. */
  first: Map<string, number>;
  /** Which person an id counts as. */
  personOf: Map<string, string>;
  /** The people who have an account. */
  signedIn: Set<string>;
}

export function people(rows: UsageDay[]): People {
  const personOf = new Map<string, string>();
  for (const r of rows) if (!personOf.has(r.uid)) personOf.set(r.uid, r.uid);
  // A row may name the guest its device was, never another account: an id is taken over only
  // if every row written under it is a guest's.
  const guestOnly = new Map<string, boolean>();
  for (const r of rows) guestOnly.set(r.uid, (guestOnly.get(r.uid) ?? true) && r.guest);
  for (const r of rows) if (r.was && r.was !== r.uid && guestOnly.get(r.was) !== false && !r.guest) personOf.set(r.was, r.uid);
  const who = (uid: string) => personOf.get(uid) ?? uid;

  // Person, day and device: the larger of each number.
  const perDevice = new Map<string, PersonDay>();
  for (const r of rows) {
    const person = who(r.uid);
    const key = `${person}|${r.dayNum}|${r.device}`;
    const have = perDevice.get(key);
    const tour = Math.max(have?.tour ?? -1, r.tour ?? -1);
    perDevice.set(key, {
      person, dayNum: r.dayNum, guest: (have?.guest ?? true) && r.guest,
      answers: Math.max(have?.answers ?? 0, r.answers), lessonSteps: Math.max(have?.lessonSteps ?? 0, r.lessonSteps),
      started: Math.max(have?.started ?? 0, r.started), finished: Math.max(have?.finished ?? 0, r.finished), minutes: Math.max(have?.minutes ?? 0, r.minutes),
      ...(tour >= 0 ? { tour } : {}),
      installed: (have?.installed ?? false) || r.installed, platform: r.platform, chesscom: (have?.chesscom ?? false) || r.chesscom,
      v: have && have.v > r.v ? have.v : r.v,
    });
  }
  // A person's devices on a day: added. The device used longest says what kind of device the day was.
  const perDay = new Map<string, PersonDay & { top: number }>();
  for (const d of perDevice.values()) {
    const key = `${d.person}|${d.dayNum}`;
    const have = perDay.get(key);
    if (!have) {
      perDay.set(key, { ...d, top: d.minutes });
      continue;
    }
    const tour = Math.max(have.tour ?? -1, d.tour ?? -1);
    perDay.set(key, {
      ...have, guest: have.guest && d.guest,
      answers: have.answers + d.answers, lessonSteps: have.lessonSteps + d.lessonSteps, started: have.started + d.started,
      finished: have.finished + d.finished, minutes: Math.min(1440, have.minutes + d.minutes),
      ...(tour >= 0 ? { tour } : {}),
      installed: have.installed || d.installed, chesscom: have.chesscom || d.chesscom, v: have.v > d.v ? have.v : d.v,
      platform: d.minutes > have.top ? d.platform : have.platform, top: Math.max(have.top, d.minutes),
    });
  }
  const days = [...perDay.values()].map(({ top: _top, ...d }) => d).sort((a, b) => a.dayNum - b.dayNum || a.person.localeCompare(b.person));

  const first = new Map<string, number>();
  const signedIn = new Set<string>();
  for (const r of rows) {
    const person = who(r.uid);
    first.set(person, Math.min(first.get(person) ?? Infinity, r.since, r.dayNum));
    if (!r.guest) signedIn.add(person);
  }
  return { days, first, personOf, signedIn };
}

const distinct = (days: PersonDay[], from: number, to: number): number => new Set(days.filter((d) => d.dayNum >= from && d.dayNum <= to).map((d) => d.person)).size;

/** People today, in the last 7 and 30 days with the period before each, and people first seen this week. */
export function glance(p: People, today: number): { today: number; d7: number; prev7: number; d30: number; prev30: number; newThisWeek: number } {
  return {
    today: distinct(p.days, today, today),
    d7: distinct(p.days, today - 6, today),
    prev7: distinct(p.days, today - 13, today - 7),
    d30: distinct(p.days, today - 29, today),
    prev30: distinct(p.days, today - 59, today - 30),
    newThisWeek: [...p.first.values()].filter((f) => f >= today - 6 && f <= today).length,
  };
}

export interface DayCount { dayNum: number; fresh: number; back: number; answers: number }

/** One entry per day, today last: people there for the first time, people who had been before, positions answered. */
export function perDay(p: People, today: number, span: 30 | 90): DayCount[] {
  const out = new Map<number, DayCount>();
  for (let d = today - span + 1; d <= today; d++) out.set(d, { dayNum: d, fresh: 0, back: 0, answers: 0 });
  for (const d of p.days) {
    const day = out.get(d.dayNum);
    if (!day) continue;
    if (p.first.get(d.person) === d.dayNum) day.fresh++;
    else day.back++;
    day.answers += d.answers;
  }
  return [...out.values()];
}

export interface FirstVisit { opened: number; toured: number; answered: number; finished: number; signedIn: number; cameBack: number }

/** Of the people first seen in the last 30 days: how many got how far. Each step is counted on its own, not as a share of the one before. */
export function firstVisit(p: People, today: number): FirstVisit {
  const out: FirstVisit = { opened: 0, toured: 0, answered: 0, finished: 0, signedIn: 0, cameBack: 0 };
  const byPerson = new Map<string, PersonDay[]>();
  for (const d of p.days) byPerson.set(d.person, [...(byPerson.get(d.person) ?? []), d]);
  for (const [person, first] of p.first) {
    if (first < today - 29 || first > today) continue;
    const days = byPerson.get(person) ?? [];
    out.opened++;
    if (days.some((d) => (d.tour ?? 0) >= 4)) out.toured++;
    if (days.some((d) => d.answers > 0)) out.answered++;
    if (days.some((d) => d.finished > 0)) out.finished++;
    if (p.signedIn.has(person)) out.signedIn++;
    if (days.some((d) => d.dayNum > first)) out.cameBack++;
  }
  return out;
}

export interface Cohort {
  /** The first day of the week the people were first seen in. */
  weekStart: number;
  n: number;
  /** How many of them were seen one, two, three and four weeks later; null where that week has not ended. */
  back: (number | null)[];
}

/** Eight weeks ending today, the latest last. */
export function cohorts(p: People, today: number): Cohort[] {
  const seen = new Map<string, number[]>();
  for (const d of p.days) seen.set(d.person, [...(seen.get(d.person) ?? []), d.dayNum]);
  const out: Cohort[] = [];
  for (let k = 7; k >= 0; k--) {
    const weekStart = today - 6 - 7 * k;
    const members = [...p.first].filter(([, f]) => f >= weekStart && f <= weekStart + 6).map(([person]) => person);
    const back = [1, 2, 3, 4].map((j) => {
      const from = weekStart + 7 * j;
      if (from + 6 > today) return null;
      return members.filter((m) => (seen.get(m) ?? []).some((d) => d >= from && d <= from + 6)).length;
    });
    out.push({ weekStart, n: members.length, back });
  }
  return out;
}

export interface Splits {
  /** People active in the last 30 days: what each of the splits adds up to. */
  people: number;
  /** [installed, in the browser] */
  installed: [number, number];
  platform: Record<UsagePlatform, number>;
  /** [linked, not linked] */
  chesscom: [number, number];
  /** App versions in use, the most used first. */
  versions: [string, number][];
}

/** Each person active in the last 30 days, read at their latest day. */
export function splits(p: People, today: number): Splits {
  const latest = new Map<string, PersonDay>();
  for (const d of p.days) {
    if (d.dayNum < today - 29 || d.dayNum > today) continue;
    const have = latest.get(d.person);
    if (!have || d.dayNum >= have.dayNum) latest.set(d.person, d);
  }
  const out: Splits = { people: latest.size, installed: [0, 0], platform: { ios: 0, android: 0, mac: 0, other: 0 }, chesscom: [0, 0], versions: [] };
  const versions = new Map<string, number>();
  for (const d of latest.values()) {
    out.installed[d.installed ? 0 : 1]++;
    out.platform[d.platform]++;
    out.chesscom[d.chesscom ? 0 : 1]++;
    versions.set(d.v, (versions.get(d.v) ?? 0) + 1);
  }
  out.versions = [...versions].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return out;
}

export interface AccountRow {
  uid: string; name: string; email: string; firstSeen: number; lastSeen: number; daysActive: number; answers: number;
  chesscom: boolean; blocked: boolean; self: boolean;
}

const DAY_MS = 86_400_000;

/** The accounts, the most recently seen first. An account with no counted day yet shows what its profile says. */
export function accountRows(profiles: Profile[], p: People, blocked: string[], selfUid: string): AccountRow[] {
  // A profile is written by its owner's device and only loosely checked by the rules of an
  // older version: nothing in it is trusted to be the type it should be.
  const text = (v: unknown, or: string): string => (typeof v === 'string' && v.trim() ? v : or);
  const day = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v / DAY_MS) : null);
  return profiles.map((pr) => {
    const uid = text(pr.uid, '?');
    const days = p.days.filter((d) => d.person === uid);
    const seen = days.map((d) => d.dayNum);
    const created = day(pr.createdAt);
    const firstSeen = Math.min(p.first.get(uid) ?? Infinity, created ?? Infinity, ...seen);
    const lastSeen = Math.max(day(pr.lastSeenAt) ?? -Infinity, created ?? -Infinity, ...seen);
    return {
      uid, name: text(pr.name, text(pr.email, uid)), email: text(pr.email, ''),
      firstSeen: Number.isFinite(firstSeen) ? firstSeen : 0,
      lastSeen: Number.isFinite(lastSeen) ? lastSeen : 0,
      daysActive: days.length, answers: days.reduce((t, d) => t + d.answers, 0),
      chesscom: !!pr.chesscom || days.some((d) => d.chesscom), blocked: blocked.includes(text(pr.email, '')), self: uid === selfUid,
    };
  }).sort((a, b) => b.lastSeen - a.lastSeen || a.name.localeCompare(b.name));
}
