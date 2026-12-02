import { describe, expect, it } from 'vitest';
import { CONCEPTS, COURSE } from '../content';
import type { Attempt, LessonEvent } from '../db/types';
import { CHECK, checkBand, checkForSession, checkRubric, checkTarget, conceptStatuses, gradeCheck, needsRefresh, nextToLearn, REFRESH_AFTER_DAYS } from './curriculum';

const T0 = Date.UTC(2026, 10, 10, 12);
let k = 0;
const ev = (conceptId: string, type: LessonEvent['type'], ts = T0 + ++k, detail?: LessonEvent['detail']): LessonEvent => ({
  uuid: `e${++k}`, deviceId: 'd', ts, tzOffsetMin: 0, conceptId, lessonId: null, url: null, type, detail,
});
const att = (over: Partial<Attempt>): Attempt => ({
  uuid: `a${++k}`, deviceId: 'd', sessionId: null, context: 'test', exerciseId: `lichess:${k}`, exerciseKind: 'puzzle',
  contentVersion: 'p@1', conceptId: null, themes: ['fork'], rating: 1000, ts: T0 + k, tzOffsetMin: 0, elapsedMs: 1,
  firstMove: null, played: [], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false, fresh: true,
  scheduledReview: false, daysSinceLast: null, schedulerVersion: 's', ...over,
});
const get = (ss: ReturnType<typeof conceptStatuses>, id: string) => ss.find((s) => s.concept.id === id)!;

describe('concept status', () => {
  it('starts every concept new and untested, not weak', () => {
    const ss = conceptStatuses(CONCEPTS, [], []);
    for (const s of ss) {
      expect(s.stage).toBe('new');
      expect(s.evidenceState).toBe('untested');
      expect(s.evidence.rate).toBeNull();
    }
  });

  it('opening a link is not completion; marking it done is self-reported teaching', () => {
    let s = get(conceptStatuses(CONCEPTS, [ev('tactics.pin', 'link-opened')], []), 'tactics.pin');
    expect(s.stage).toBe('started');
    expect(s.taughtVia).toBeNull();
    s = get(conceptStatuses(CONCEPTS, [ev('tactics.pin', 'link-opened'), ev('tactics.pin', 'link-marked-done')], []), 'tactics.pin');
    expect(s.stage).toBe('taught');
    expect(s.taughtVia).toBe('self-reported-link');
  });

  it('finishing a local lesson teaches; only a passed independent check demonstrates', () => {
    const taught = [ev('tactics.double-attack', 'local-started'), ev('tactics.double-attack', 'local-completed')];
    let s = get(conceptStatuses(CONCEPTS, taught, []), 'tactics.double-attack');
    expect(s.stage).toBe('taught');
    expect(s.taughtVia).toBe('local-lesson');
    s = get(conceptStatuses(CONCEPTS, [...taught, ev('tactics.double-attack', 'check-failed')], []), 'tactics.double-attack');
    expect(s.stage).toBe('taught');
    expect(s.lastCheck?.passed).toBe(false);
    s = get(conceptStatuses(CONCEPTS, [...taught, ev('tactics.double-attack', 'check-passed')], []), 'tactics.double-attack');
    expect(s.stage).toBe('demonstrated');
    expect(s.demonstratedVia).toBe('check');
  });

  it('a check passed without any lesson is a pre-test skip', () => {
    const s = get(conceptStatuses(CONCEPTS, [ev('mate.in-one', 'check-passed')], []), 'mate.in-one');
    expect(s.stage).toBe('demonstrated');
    expect(s.demonstratedVia).toBe('pretest');
  });

  it('prerequisites are met only by demonstration', () => {
    let s = get(conceptStatuses(CONCEPTS, [], []), 'tactics.double-attack');
    expect(s.prereqsMet).toBe(false);
    expect(s.unmetPrereqs).toEqual(['safety.hanging-pieces']);
    s = get(conceptStatuses(CONCEPTS, [ev('safety.hanging-pieces', 'check-passed')], []), 'tactics.double-attack');
    expect(s.prereqsMet).toBe(true);
  });

  it('evidence uses unseen attempts on the concept themes; a few observations are provisional', () => {
    const s = get(conceptStatuses(CONCEPTS, [], [att({}), att({ outcome: 'fail' }), att({ themes: ['pin'] })]), 'tactics.double-attack');
    expect(s.evidence.n).toBe(2);
    expect(s.evidenceState).toBe('provisional');
  });
});

describe('check-understanding rubric', () => {
  it('is drawn from a band that begins 600 under the practice level, never over 1500, and follows the level down to the bottom of the pack (ADR-065, ADR-067)', () => {
    expect(checkBand({ level: 1602, n: 213 })).toEqual({ lo: 1000, hi: 1400 });
    expect(checkBand({ level: 1699, n: 213 })).toEqual({ lo: 1000, hi: 1400 });
    expect(checkBand({ level: 1700, n: 213 })).toEqual({ lo: 1100, hi: 1500 });
    expect(checkBand({ level: 2600, n: 213 })).toEqual({ lo: 1500, hi: 1900 });
    // It used never to begin under 900, which someone at 700 could not pass.
    expect(checkBand({ level: 1200, n: 100 })).toEqual({ lo: 600, hi: 1000 });
    expect(checkBand({ level: 700, n: 213 })).toEqual({ lo: 400, hi: 800 });
    expect(checkBand({ level: 300, n: 213 })).toEqual({ lo: 400, hi: 800 });
    // A level resting on few answers may make a check easier, never harder than the band everyone had.
    expect(checkBand({ level: 1700, n: 19 })).toEqual({ lo: 900, hi: 1300 });
    expect(checkBand({ level: 800, n: 0 })).toEqual({ lo: 400, hi: 800 });
    expect(checkBand({ level: 1150, n: 6 })).toEqual({ lo: 500, hi: 900 });
    // The band is part of what was passed.
    expect(checkRubric({ lo: 900, hi: 1300 })).toBe(CHECK.rubric);
    expect(checkRubric({ lo: 1000, hi: 1400 })).toContain('check-v3');
    expect(checkRubric({ lo: 1000, hi: 1400 })).toContain('1000–1399');
    expect(checkRubric({ lo: 900, hi: 1500 })).toContain('900–1499');
  });

  it('looks around the middle of the band, and lower for someone whose level is inside it', () => {
    expect(checkTarget({ lo: 1000, hi: 1400 }, 1602)).toBe(1200);
    expect(checkTarget({ lo: 400, hi: 800 }, 700)).toBe(500);
    expect(checkTarget({ lo: 400, hi: 800 }, 800)).toBe(600);
    expect(checkTarget({ lo: 400, hi: 800 }, 450)).toBe(400);
  });

  it(`passes at ${CHECK.pass} of ${CHECK.size} first-try solves without hints`, () => {
    const mk = (good: number) => Array.from({ length: CHECK.size }, (_, i) => att({ outcome: i < good ? 'success' : 'fail' }));
    expect(gradeCheck(mk(CHECK.pass)).passed).toBe(true);
    expect(gradeCheck(mk(CHECK.pass - 1)).passed).toBe(false);
    expect(gradeCheck(mk(CHECK.size).map((a, i) => (i < 2 ? { ...a, outcome: 'assisted' as const } : a))).passed).toBe(false);
  });
  it('is incomplete until enough puzzles were attempted', () => {
    expect(gradeCheck([att({})]).complete).toBe(false);
  });
});

describe('next concept to learn', () => {
  it('picks the first concept in order whose prerequisites are met', () => {
    const r = nextToLearn(conceptStatuses(CONCEPTS, [], []), { online: true });
    expect(r.pick?.concept.id).toBe('safety.hanging-pieces');
  });

  it('offline, skips link-only concepts, says so, and offers a local lesson instead', () => {
    // The case is built from the catalogue (it used to name "Defending against threats", which has a
    // lesson on the device now): the first topic in order that only has links, everything before it passed.
    const linkOnly = COURSE.find((c) => c.localLessons.length === 0 && c.links.length > 0)!;
    const events = COURSE.filter((c) => c.order < linkOnly.order).map((c) => ev(c.id, 'check-passed'));
    const r = nextToLearn(conceptStatuses(CONCEPTS, events, []), { online: false });
    expect(r.deferred?.concept.id).toBe(linkOnly.id); // link-only, first in order
    expect(r.pick?.concept.localLessons.length).toBeGreaterThan(0); // has a local lesson
    expect(r.pick!.concept.order).toBeGreaterThan(linkOnly.order);
    expect(r.pick?.offlineLesson).toBe(true);
    // At the very start nothing has to be deferred: the first concepts are on the device.
    const fresh = nextToLearn(conceptStatuses(CONCEPTS, [], []), { online: false });
    expect(fresh.deferred).toBeNull();
    expect(fresh.pick?.concept.id).toBe('safety.hanging-pieces');
  });

  it('never returns a demonstrated concept or one already taught', () => {
    const events = CONCEPTS.flatMap((c) => [ev(c.id, 'link-marked-done')]);
    expect(nextToLearn(conceptStatuses(CONCEPTS, events, []), { online: true }).pick).toBeNull();
  });
});

describe('a check that was not passed brings its lesson back (ADR-067)', () => {
  const DAY = 86_400_000;
  const day = (n: number, h = 12) => new Date(2026, 10, 10 + n, h).getTime();
  const id = 'endgame.opposition';
  // The owner's history: the lesson, a check failed two days on, the same check failed again eight days later.
  const read = ev(id, 'local-completed', day(0));
  const failed = ev(id, 'check-failed', day(2), { correct: 1, total: 5, attemptUuids: [], rubric: 'r' });

  it('the check is not asked again until the lesson has been gone through again, and then not on that day', () => {
    let ss = conceptStatuses(CONCEPTS, [read], []);
    expect(get(ss, id).again).toBe(false);
    expect(checkForSession(ss, day(1))?.concept.id).toBe(id);
    ss = conceptStatuses(CONCEPTS, [read, failed], []);
    expect(get(ss, id).again).toBe(true);
    expect(get(ss, id).stage).toBe('taught');
    expect(checkForSession(ss, day(3))).toBeNull();
    expect(checkForSession(ss, day(10))).toBeNull();
    ss = conceptStatuses(CONCEPTS, [read, failed, ev(id, 'local-completed', day(10))], []);
    expect(get(ss, id).again).toBe(false);
    expect(get(ss, id).taughtCount).toBe(2);
    expect(checkForSession(ss, day(10, 20))).toBeNull();
    expect(checkForSession(ss, day(11))?.concept.id).toBe(id);
  });

  it('the lesson is the next thing to learn, before a new topic', () => {
    const r = nextToLearn(conceptStatuses(CONCEPTS, [read, failed], []), { online: false });
    expect(r.again).toBe(true);
    expect(r.pick?.concept.id).toBe(id);
    expect(nextToLearn(conceptStatuses(CONCEPTS, [read], []), { online: false }).again).toBe(false);
  });

  it('read again, its check comes on a later day and that day has a new lesson; failed again, the lesson is back (no topic is left stranded)', () => {
    const reread = ev(id, 'local-completed', day(5));
    // The day after the second reading: the check is due and the lesson of the day is a new one.
    let ss = conceptStatuses(CONCEPTS, [read, failed, reread], []);
    expect(checkForSession(ss, day(6))?.concept.id).toBe(id);
    expect(nextToLearn(ss, { online: true, now: day(6) })).toMatchObject({ again: false });
    expect(nextToLearn(ss, { online: true, now: day(6) }).pick?.stage).toBe('new');
    // Failed a second time: the lesson is back, also when the new lesson of the day before was never read.
    ss = conceptStatuses(CONCEPTS, [read, failed, reread, ev(id, 'check-failed', day(6))], []);
    expect(nextToLearn(ss, { online: true, now: day(7) })).toMatchObject({ again: true });
    expect(nextToLearn(ss, { online: true, now: day(7) }).pick?.concept.id).toBe(id);
  });

  it('of two lessons that are back, the one on the device goes first', () => {
    const linked = CONCEPTS.find((c) => c.localLessons.length === 0 && c.links.length > 0 && c.assessment.kind !== 'none-yet')!;
    const events = [ev(linked.id, 'link-marked-done', day(0)), ev(linked.id, 'check-failed', day(1)), read, failed];
    expect(nextToLearn(conceptStatuses(CONCEPTS, events, []), { online: true, now: day(3) }).pick?.concept.id).toBe(id);
  });

  it('a returned lesson that was opened on an earlier day and left is not put in the way of a new one again', () => {
    const at = (now: number, extra: LessonEvent[] = []) => nextToLearn(conceptStatuses(CONCEPTS, [read, failed, ...extra], []), { online: false, now });
    // Offered the day after the failure, and still on the day it is opened.
    expect(at(day(3)).pick?.concept.id).toBe(id);
    const opened = ev(id, 'local-started', day(3, 9));
    expect(at(day(3, 18), [opened]).pick?.concept.id).toBe(id);
    // Left unfinished: the next day a new lesson is taught; the topic still waits for its lesson.
    const next = at(day(4), [opened]);
    expect(next.again).toBe(false);
    expect(next.pick?.stage).toBe('new');
    const ss = conceptStatuses(CONCEPTS, [read, failed, opened], []);
    expect(get(ss, id).again).toBe(true);
    expect(checkForSession(ss, day(4))).toBeNull();
    // With nothing new to teach it is offered after all.
    const all = CONCEPTS.filter((c) => c.id !== id && (c.localLessons.length || c.links.length)).map((c) => ev(c.id, 'local-completed', day(1)));
    expect(nextToLearn(conceptStatuses(CONCEPTS, [read, failed, opened, ...all], []), { online: true, now: day(4) }).pick?.concept.id).toBe(id);
    // A lesson opened before the failure does not count as passed over.
    expect(at(day(4), [ev(id, 'local-started', day(1))]).pick?.concept.id).toBe(id);
  });

  it('a lesson that is only linked comes back when there is a connection, and a passed check is never brought back', () => {
    const linked = CONCEPTS.find((c) => c.localLessons.length === 0 && c.links.length > 0 && c.prereqs.length === 0 && c.assessment.kind !== 'none-yet');
    if (linked) {
      const evs = [ev(linked.id, 'link-marked-done', day(0)), ev(linked.id, 'check-failed', day(2))];
      expect(nextToLearn(conceptStatuses(CONCEPTS, evs, []), { online: true }).pick?.concept.id).toBe(linked.id);
      expect(nextToLearn(conceptStatuses(CONCEPTS, evs, []), { online: false }).again).toBe(false);
    }
    const passed = conceptStatuses(CONCEPTS, [read, failed, ev(id, 'check-passed', day(4)), ev(id, 'check-failed', day(4 + REFRESH_AFTER_DAYS))], []);
    expect(get(passed, id).again).toBe(false);
    expect(DAY).toBeGreaterThan(0);
  });
});

describe('the rules of the game, for someone new to chess (ADR-067)', () => {
  const RULES = ['rules.board', 'rules.moves', 'rules.pawn-castling'];
  it('are topics with an audience, on the device, with no test, before the course', () => {
    const rules = CONCEPTS.filter((c) => c.audience === 'new-to-chess');
    expect(rules.map((c) => c.id)).toEqual(RULES);
    for (const c of rules) {
      // Since ADR-079: a lesson done on the board first, the book's chapter second.
      expect(c.localLessons).toHaveLength(2);
      expect(c.assessment.kind).toBe('none-yet');
      expect(c.order).toBeLessThan(COURSE[0]!.order);
    }
    expect(COURSE).toHaveLength(29);
  });

  it('are planned only for a person who said they are new, one after the other, and then the course begins', () => {
    const none = conceptStatuses(CONCEPTS, [], []);
    expect(nextToLearn(none, { online: false }).pick?.concept.id).toBe('safety.hanging-pieces');
    expect(nextToLearn(none, { online: false, newToChess: false }).pick?.concept.id).toBe('safety.hanging-pieces');
    const read: LessonEvent[] = [];
    for (const id of RULES) {
      expect(nextToLearn(conceptStatuses(CONCEPTS, read, []), { online: false, newToChess: true }).pick?.concept.id).toBe(id);
      read.push(ev(id, 'local-completed'));
    }
    expect(nextToLearn(conceptStatuses(CONCEPTS, read, []), { online: false, newToChess: true }).pick?.concept.id).toBe('safety.hanging-pieces');
  });

  it('having read them is enough: they have no test, are never "test due" and never come back as "lesson again"', () => {
    const ss = conceptStatuses(CONCEPTS, [ev('rules.board', 'local-completed', T0 - 5 * 86_400_000)], []);
    const s = get(ss, 'rules.board');
    expect(s.stage).toBe('taught');
    expect(s.assessable).toBe(false);
    expect(s.again).toBe(false);
    expect(checkForSession(ss, T0)).toBeNull();
    expect(get(ss, 'rules.moves').prereqsMet).toBe(true);
  });
});

describe('a concept assessed by exact endgame play-outs', () => {
  const kpk = (over: Partial<Attempt>) => att({ exerciseKind: 'endgame', themes: ['kpk', 'win'], rating: null, ...over });
  it('takes its evidence from endgame play-outs, not from puzzles tagged as pawn endgames', () => {
    const s = get(conceptStatuses(CONCEPTS, [], [kpk({}), kpk({ outcome: 'fail' }), att({ themes: ['pawnEndgame'] })]), 'endgame.opposition');
    expect(s.assessable).toBe(true);
    expect(s.evidence.n).toBe(2);
    expect(s.evidence.successes).toBe(1);
    expect(s.evidenceState).toBe('provisional');
  });
  it('is untested until an ending has been played out', () => {
    expect(get(conceptStatuses(CONCEPTS, [], [att({ themes: ['pawnEndgame'] })]), 'endgame.opposition').evidenceState).toBe('untested');
  });
});

describe('when a check is given inside a session', () => {
  const DAY = 86_400_000;
  const morning = new Date(2026, 10, 10, 9, 0).getTime();
  const statuses = (events: LessonEvent[]) => conceptStatuses(CONCEPTS, events, []);

  it('is not given on the day the lesson was studied: solving the same idea minutes later shows little', () => {
    const ss = statuses([ev('tactics.skewer', 'local-completed', morning)]);
    expect(checkForSession(ss, morning + 3_600_000)).toBeNull();
    expect(checkForSession(ss, new Date(2026, 10, 10, 23, 50).getTime())).toBeNull();
    const next = checkForSession(ss, new Date(2026, 10, 11, 0, 30).getTime());
    expect(next?.concept.id).toBe('tactics.skewer');
    // A new calendar day alone is not a delay: a lesson at 23:55 is not checked at 00:05.
    const late = statuses([ev('tactics.skewer', 'local-completed', new Date(2026, 10, 10, 23, 55).getTime())]);
    expect(checkForSession(late, new Date(2026, 10, 11, 0, 5).getTime())).toBeNull();
    expect(checkForSession(late, new Date(2026, 10, 11, 8, 0).getTime())?.concept.id).toBe('tactics.skewer');
    expect(next?.why).toBe('first');
  });

  it('takes the concept that has waited longest first', () => {
    const ss = statuses([ev('tactics.pin', 'local-completed', morning - 2 * DAY), ev('tactics.skewer', 'local-completed', morning - 5 * DAY)]);
    expect(checkForSession(ss, morning)?.concept.id).toBe('tactics.skewer');
  });

  it('a passed check is not permanent: it is asked again after a few weeks, and a later miss shows as needing a refresh', () => {
    const passedAt = morning - (REFRESH_AFTER_DAYS + 1) * DAY;
    const base = [ev('tactics.skewer', 'local-completed', passedAt - DAY), ev('tactics.skewer', 'check-passed', passedAt)];
    let ss = statuses(base);
    const fork = () => get(ss, 'tactics.skewer');
    expect(fork().stage).toBe('demonstrated');
    expect(needsRefresh(fork(), passedAt + 5 * DAY)).toBe(false);
    expect(checkForSession(ss, passedAt + 5 * DAY)).toBeNull();
    expect(needsRefresh(fork(), morning)).toBe(true);
    expect(checkForSession(ss, morning)).toMatchObject({ why: 'refresh' });
    expect(checkForSession(ss, morning)?.concept.id).toBe('tactics.skewer');

    // The re-check is failed: still counted as demonstrated for what it unlocks, but flagged, and asked again on a later day.
    ss = statuses([...base, ev('tactics.skewer', 'check-failed', morning)]);
    expect(fork().stage).toBe('demonstrated');
    expect(needsRefresh(fork(), morning + 1000)).toBe(true);
    expect(checkForSession(ss, morning + 1000)).toBeNull(); // not twice on one day
    expect(checkForSession(ss, morning + DAY)?.concept.id).toBe('tactics.skewer');

    // Passed again: fresh for another period.
    ss = statuses([...base, ev('tactics.skewer', 'check-failed', morning), ev('tactics.skewer', 'check-passed', morning + DAY)]);
    expect(needsRefresh(fork(), morning + 2 * DAY)).toBe(false);
    expect(checkForSession(ss, morning + 2 * DAY)).toBeNull();
  });

  it('a first check comes before a refresh', () => {
    const old = morning - 40 * DAY;
    const ss = statuses([
      ev('tactics.skewer', 'local-completed', old - DAY), ev('tactics.skewer', 'check-passed', old),
      ev('tactics.pin', 'local-completed', morning - DAY),
    ]);
    expect(checkForSession(ss, morning)).toMatchObject({ why: 'first' });
    expect(checkForSession(ss, morning)?.concept.id).toBe('tactics.pin');
  });
});

describe('lessons stored on the phone come first', () => {
  it('online too: a concept with only linked lessons does not hold up the on-device lessons behind it', () => {
    const linkOnly = COURSE.find((c) => c.localLessons.length === 0 && c.links.length > 0)!;
    const events = COURSE.filter((c) => c.order < linkOnly.order).map((c) => ev(c.id, 'check-passed'));
    const r = nextToLearn(conceptStatuses(CONCEPTS, events, []), { online: true });
    expect(r.pick?.offlineLesson).toBe(true);
    expect(r.pick!.concept.order).toBeGreaterThan(linkOnly.order);
    expect(r.deferred?.concept.id).toBe(linkOnly.id); // said to be waiting, not silently skipped
  });
  it('a linked lesson is offered when online and nothing on the device is ready', () => {
    const done = CONCEPTS.filter((c) => c.localLessons.length > 0).map((c) => ev(c.id, 'check-passed'));
    const online = nextToLearn(conceptStatuses(CONCEPTS, done, []), { online: true });
    expect(online.pick).not.toBeNull();
    expect(online.pick!.offlineLesson).toBe(false);
    const offline = nextToLearn(conceptStatuses(CONCEPTS, done, []), { online: false });
    expect(offline.pick).toBeNull();
    expect(offline.deferred?.concept.id).toBe(online.pick!.concept.id);
  });
});

