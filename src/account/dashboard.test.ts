import { describe, expect, it } from 'vitest';
import { accountRows, cohorts, firstVisit, glance, people, perDay, splits } from './dashboard';
import type { Profile, UsageDay } from './types';

/** "Today" of the fixture; days are written as distances back from it. */
const T = 20_800;
function row(uid: string, back: number, over: Partial<UsageDay> = {}): UsageDay {
  const dayNum = T - back;
  return {
    uid, dayNum, day: 'x', device: 'aaaaaaaa', since: dayNum, guest: false, answers: 5, lessonSteps: 1, started: 1, finished: 0, minutes: 6,
    installed: false, platform: 'ios', chesscom: false, v: '0.1.0', ...over,
  };
}
/**
 * Six people over six weeks:
 *  ann    an account from long ago, on most days, two devices on one of them;
 *  bo     a guest three days ago who signed in two days ago (anon-bo, then bo), back today;
 *  cy     a guest today who left the tour on its second screen and answered nothing;
 *  dee    a guest ten days ago, finished a session, never came back;
 *  eli    first seen 23 days ago, back a week and two weeks later;
 *  fay    first seen 40 days ago, never again.
 */
const ROWS: UsageDay[] = [
  row('ann', 0, { since: T - 300, answers: 10, installed: true, v: '0.2.0' }),
  row('ann', 1, { since: T - 300, answers: 4, installed: true }),
  row('ann', 1, { since: T - 300, answers: 7, device: 'bbbbbbbb', platform: 'mac', minutes: 3 }),
  row('ann', 8, { since: T - 300, installed: true }),
  row('ann', 35, { since: T - 300 }),
  row('anon-bo', 3, { guest: true, tour: 4, answers: 3, finished: 1 }),
  row('anon-bo', 2, { guest: true, since: T - 3, answers: 2 }),
  // The day bo signed in: the same answers under the same device, now under the account.
  row('bo', 2, { was: 'anon-bo', since: T - 3, answers: 6, chesscom: true }),
  row('bo', 0, { was: 'anon-bo', since: T - 3, answers: 1, chesscom: true, platform: 'android' }),
  row('anon-cy', 0, { guest: true, tour: 2, answers: 0, lessonSteps: 0, started: 0, minutes: 1 }),
  row('anon-dee', 10, { guest: true, tour: 4, finished: 1 }),
  row('anon-eli', 23, { guest: true, tour: 3 }),
  row('anon-eli', 16, { guest: true, since: T - 23 }),
  row('anon-eli', 9, { guest: true, since: T - 23 }),
  row('anon-fay', 40, { guest: true }),
];
const P = people(ROWS);

describe('who is a person', () => {
  it('a guest who signed in is one person, first seen on the guest\'s first day', () => {
    expect(P.personOf.get('anon-bo')).toBe('bo');
    expect(P.first.get('bo')).toBe(T - 3);
    expect(P.first.has('anon-bo')).toBe(false);
    expect(P.signedIn.has('bo')).toBe(true);
    expect(P.signedIn.has('anon-cy')).toBe(false);
  });
  it('two rows for the same person, day and device give the larger number, not their sum', () => {
    const day = P.days.find((d) => d.person === 'bo' && d.dayNum === T - 2)!;
    expect(day.answers).toBe(6);
    expect(day.guest).toBe(false);
    expect(day.chesscom).toBe(true);
  });
  it('two devices on one day are added', () => {
    const day = P.days.find((d) => d.person === 'ann' && d.dayNum === T - 1)!;
    expect(day.answers).toBe(11);
    expect(day.minutes).toBe(9);
    expect(day.installed).toBe(true);
  });
  it('a person\'s first day is the earliest any of their rows names', () => {
    expect(P.first.get('ann')).toBe(T - 300);
    expect(P.first.get('anon-eli')).toBe(T - 23);
  });
});

describe('at a glance', () => {
  it('counts people, not rows, and gives the period before', () => {
    expect(glance(P, T)).toEqual({ today: 3, d7: 3, prev7: 3, d30: 5, prev30: 2, newThisWeek: 2 });
  });
});

describe('people and practice per day', () => {
  const days = perDay(P, T, 30);
  it('has one entry per day, today last, with zeros where nobody came', () => {
    expect(days).toHaveLength(30);
    expect(days.at(-1)!.dayNum).toBe(T);
    expect(days.find((d) => d.dayNum === T - 5)).toEqual({ dayNum: T - 5, fresh: 0, back: 0, answers: 0 });
  });
  it('splits the people of a day into new and returning, and adds their answers', () => {
    expect(days.at(-1)).toEqual({ dayNum: T, fresh: 1, back: 2, answers: 11 });
    expect(days.find((d) => d.dayNum === T - 3)).toEqual({ dayNum: T - 3, fresh: 1, back: 0, answers: 3 });
    expect(days.find((d) => d.dayNum === T - 2)).toEqual({ dayNum: T - 2, fresh: 0, back: 1, answers: 6 });
  });
  it('covers ninety days when asked', () => {
    expect(perDay(P, T, 90)).toHaveLength(90);
  });
});

describe('a first visit', () => {
  it('counts each step for the people first seen in the last 30 days only', () => {
    // bo, cy, dee and eli; ann and fay were first seen earlier.
    expect(firstVisit(P, T)).toEqual({ opened: 4, toured: 2, answered: 3, finished: 2, signedIn: 1, cameBack: 2 });
  });
});

describe('coming back, by the week people were first seen', () => {
  const weeks = cohorts(P, T);
  it('gives eight weeks, the latest last, each with how many people it holds', () => {
    expect(weeks).toHaveLength(8);
    expect(weeks.at(-1)!.weekStart).toBe(T - 6);
    expect(weeks.map((w) => w.n)).toEqual([0, 0, 1, 0, 1, 0, 1, 2]);
  });
  it('counts who was seen one to four weeks later, and leaves a week that has not ended empty', () => {
    const eli = weeks.find((w) => w.weekStart === T - 27)!;
    expect(eli.back).toEqual([1, 1, 0, null]);
    const dee = weeks.find((w) => w.weekStart === T - 13)!;
    expect(dee.back).toEqual([0, null, null, null]);
    expect(weeks.at(-1)!.back).toEqual([null, null, null, null]);
    const fay = weeks.find((w) => w.weekStart === T - 41)!;
    expect(fay.back).toEqual([0, 0, 0, 0]);
  });
});

describe('how they use it', () => {
  it('reads each person active in the last 30 days at their latest day', () => {
    const s = splits(P, T);
    expect(s.people).toBe(5);
    expect(s.installed).toEqual([1, 4]);
    expect(s.platform).toEqual({ ios: 4, android: 1, mac: 0, other: 0 });
    expect(s.chesscom).toEqual([1, 4]);
    expect(s.versions).toEqual([['0.1.0', 4], ['0.2.0', 1]]);
  });
});

describe('the accounts list', () => {
  const profile = (uid: string, over: Partial<Profile> = {}): Profile => ({ uid, email: `${uid}@example.com`, name: uid, chesscom: null, createdAt: (T - 50) * 86_400_000, lastSeenAt: (T - 4) * 86_400_000, appVersion: 't', onboarded: true, copyAt: null, ...over });
  const list = accountRows([profile('ann'), profile('bo', { chesscom: 'bo-plays', createdAt: (T - 2) * 86_400_000 }), profile('zed')], P, ['zed@example.com'], 'ann');
  it('gives days active and positions, the latest first', () => {
    expect(list.map((r) => r.uid)).toEqual(['ann', 'bo', 'zed']);
    expect(list[0]).toMatchObject({ daysActive: 4, answers: 31, firstSeen: T - 300, lastSeen: T, self: true, blocked: false });
    expect(list[1]).toMatchObject({ daysActive: 3, answers: 10, firstSeen: T - 3, lastSeen: T, chesscom: true, self: false });
  });
  it('an account with no counted day shows what its profile says, and whether it is blocked', () => {
    expect(list[2]).toMatchObject({ daysActive: 0, answers: 0, firstSeen: T - 50, lastSeen: T - 4, blocked: true });
  });
});

describe('with nothing counted yet', () => {
  it('everything is zero or empty', () => {
    const none = people([]);
    expect(glance(none, T)).toEqual({ today: 0, d7: 0, prev7: 0, d30: 0, prev30: 0, newThisWeek: 0 });
    expect(perDay(none, T, 30).every((d) => d.fresh + d.back + d.answers === 0)).toBe(true);
    expect(firstVisit(none, T)).toEqual({ opened: 0, toured: 0, answered: 0, finished: 0, signedIn: 0, cameBack: 0 });
    expect(cohorts(none, T).every((w) => w.n === 0)).toBe(true);
    expect(splits(none, T)).toEqual({ people: 0, installed: [0, 0], platform: { ios: 0, android: 0, mac: 0, other: 0 }, chesscom: [0, 0], versions: [] });
    expect(accountRows([], none, [], 'x')).toEqual([]);
  });
});

describe('rows that say more than they may (the review of ADR-066)', () => {
  it('an account cannot take another account\'s days by naming it as the guest it was', () => {
    const rows = [row('victim', 1, { answers: 40 }), row('victim', 0, { answers: 2 }), row('thief', 0, { was: 'victim', answers: 1 })];
    const p = people(rows);
    expect(p.personOf.get('victim')).toBe('victim');
    expect(p.days.filter((d) => d.person === 'thief').map((d) => d.answers)).toEqual([1]);
    expect(p.days.filter((d) => d.person === 'victim').map((d) => d.answers)).toEqual([40, 2]);
  });
  it('a profile whose name is not text does not break the list', () => {
    const odd = { uid: 'odd', email: 'odd@example.com', name: { a: 1 }, chesscom: null, createdAt: 'x', lastSeenAt: undefined, appVersion: 't', onboarded: true, copyAt: null } as unknown as Profile;
    const plain = { uid: 'ok', email: 'ok@example.com', name: 'Ok', chesscom: null, createdAt: (T - 5) * 86_400_000, lastSeenAt: (T - 1) * 86_400_000, appVersion: 't', onboarded: true, copyAt: null };
    const list = accountRows([odd, plain], people([]), [], 'ok');
    expect(list).toHaveLength(2);
    for (const r of list) {
      expect(typeof r.name).toBe('string');
      expect(typeof r.email).toBe('string');
      expect(Number.isFinite(r.firstSeen)).toBe(true);
      expect(Number.isFinite(r.lastSeen)).toBe(true);
    }
  });
});
