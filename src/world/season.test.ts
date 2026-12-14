import { describe, expect, it } from 'vitest';
import { CONCEPTS, COURSE } from '../content';
import type { LessonEvent } from '../db/types';
import { conceptStatuses } from '../learn/curriculum';
import type { MotifEvent } from '../games/motifs';
import { BRIDGE_SHIFT, letterLine, routeShift, routeToday, STOPS, stopTopics, worldState } from './season';

const T0 = Date.UTC(2026, 10, 10, 12);
let k = 0;
const ev = (conceptId: string, type: LessonEvent['type'], ts = T0 + ++k): LessonEvent => ({
  uuid: `e${++k}`, deviceId: 'd', ts, tzOffsetMin: 0, conceptId, lessonId: null, url: null, type,
});
const order = COURSE.map((c) => c.id);

describe('the season', () => {
  it('shares every course topic out over twelve stops, in course order, the later stops longer', () => {
    const groups = stopTopics(order);
    expect(groups).toHaveLength(STOPS.length);
    expect(groups.flat()).toEqual(order);
    const sizes = groups.map((g) => g.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes.every((n) => n > 0)).toBe(true);
  });

  it('starts at the first stop with nothing walked, lit or received', () => {
    const w = worldState(conceptStatuses(CONCEPTS, [], []));
    expect(w).toMatchObject({ here: 0, road: 0, lights: 0, letters: 0, home: false, act: 1, doorstep: false });
  });

  it('moves the road only when every topic of a stop is read, and lights only on a passed test', () => {
    const [first, second] = stopTopics(order);
    // One of the first stop's two topics read: still at the first stop.
    let w = worldState(conceptStatuses(CONCEPTS, [ev(first![0]!, 'local-completed')], []));
    expect(w.here).toBe(0);
    expect(w.stops[0]!.lights).toBe(0);
    // Both read: the road moves on; no test passed, so no light.
    const read = first!.map((id) => ev(id, 'local-completed'));
    w = worldState(conceptStatuses(CONCEPTS, read, []));
    expect(w).toMatchObject({ here: 1, road: 1, lights: 0 });
    expect(w.stops[0]!.walked).toBe(true);
    // A test passed alone lights a lantern there.
    w = worldState(conceptStatuses(CONCEPTS, [...read, ev(first![1]!, 'check-passed')], []));
    expect(w.stops[0]!.lights).toBe(1);
    expect(w.lights).toBe(1);
    // A topic of a later stop read out of order does not carry the pawn past an unread one.
    w = worldState(conceptStatuses(CONCEPTS, [ev(second![0]!, 'local-completed'), ev(second![1]!, 'local-completed')], []));
    expect(w.here).toBe(0);
    expect(w.stops[1]!.walked).toBe(true);
  });

  it('is home once every topic is read, in the last act', () => {
    const w = worldState(conceptStatuses(CONCEPTS, order.map((id) => ev(id, 'local-completed')), []));
    expect(w).toMatchObject({ home: true, road: 12, here: 11, act: 3 });
  });

  it('follows the lessons on the device: a topic only linked does not hold the pawn back, but is needed to come home', () => {
    const local = order.filter((id) => CONCEPTS.find((c) => c.id === id)!.localLessons.length > 0);
    const linked = order.filter((id) => { const c = CONCEPTS.find((x) => x.id === id)!; return c.localLessons.length === 0 && c.links.length > 0; });
    expect(linked.length).toBeGreaterThan(0);
    // Every lesson on the device read and none of the linked ones: at the last stop, not home.
    let w = worldState(conceptStatuses(CONCEPTS, local.map((id) => ev(id, 'local-completed')), []));
    expect(w).toMatchObject({ home: false, here: 11, road: 11 });
    // The linked ones read too: home, though a topic with no lesson at all was never read.
    w = worldState(conceptStatuses(CONCEPTS, [...local, ...linked].map((id) => ev(id, 'local-completed')), []));
    expect(w).toMatchObject({ home: true, road: 12 });
    expect(order.length).toBeGreaterThan(local.length + linked.length);
  });

  it('keeps the pawn at the door for someone new to chess until the rules are read', () => {
    const w = worldState(conceptStatuses(CONCEPTS, [], []), [], Date.now(), true);
    expect(w.doorstep).toBe(true);
    const rules = CONCEPTS.filter((c) => c.audience).map((c) => ev(c.id, 'local-completed'));
    expect(worldState(conceptStatuses(CONCEPTS, rules, []), [], Date.now(), true).doorstep).toBe(false);
  });

  it('sends a letter for a chance he took in a game played after the topic was read, and none for one before or one missed', () => {
    const read = ev('tactics.double-attack', 'local-completed', Date.UTC(2026, 11, 2, 12));
    const game = (endDate: string) => ({ endDate, timeClass: 'rapid', opponentRating: 1150 }) as unknown as MotifEvent['game'];
    const events = [
      { game: game('2026-12-08'), motif: 'fork', side: 'for', taken: true },
      { game: game('2026-11-20'), motif: 'fork', side: 'for', taken: true },
      { game: game('2026-12-09'), motif: 'fork', side: 'for', taken: false },
      { game: game('2026-12-09'), motif: 'fork', side: 'against' },
    ] as unknown as MotifEvent[];
    const w = worldState(conceptStatuses(CONCEPTS, [read], []), events);
    expect(w.letters).toBe(1);
    const stop = w.stops.find((s) => s.topics.some((t) => t.concept.id === 'tactics.double-attack'))!;
    expect(stop.letters).toHaveLength(1);
    expect(letterLine(stop.letters[0]!)).toBe('You took a fork in a rapid game against a 1150, Tue 8 Dec.');
  });
});

describe('the crossing', () => {
  it('the ferry, and a session from before the choice existed, keep the level as it is; the bridge aims a little higher', () => {
    expect(routeShift('ferry')).toBe(0);
    expect(routeShift(undefined)).toBe(0);
    expect(routeShift('bridge')).toBe(BRIDGE_SHIFT);
    expect(BRIDGE_SHIFT).toBeGreaterThan(0);
  });

  it('keeps the crossing for the day it was chosen, and starts each new day on the ferry', () => {
    expect(routeToday({ route: 'bridge', date: '2026-12-14' }, '2026-12-14')).toBe('bridge');
    expect(routeToday({ route: 'bridge', date: '2026-12-13' }, '2026-12-14')).toBe('ferry');
    // Kept before it had a date: a past day's.
    expect(routeToday('bridge', '2026-12-14')).toBe('ferry');
    expect(routeToday(undefined, '2026-12-14')).toBe('ferry');
  });
});
