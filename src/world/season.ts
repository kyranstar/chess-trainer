/**
 * The Upstream Sea (ADR-106): the course drawn as one river with twelve stops, three acts and
 * a few people met on the way. It is a picture of progress the app already measures, and
 * nothing in it is worked out anywhere else:
 *
 *   the course's topics, in course order, are shared out over the twelve stops;
 *   the road reaches a stop once every topic before it has been read (stage taught or demonstrated);
 *   a stop's lights are its topics whose test was passed alone (stage demonstrated, as learnedCount);
 *   a letter is a chance of a topic's idea that he took in one of his own games after reading it
 *   (the engine-found chances of ../games/motifs.ts, for the topics that have a motif).
 *
 * Nothing goes backwards and nothing is spent. The story's words are fixed lines that say where
 * the pawn is; they never explain chess (the lessons and the verdicts do that).
 */
import type { ConceptStatus } from '../learn/curriculum';
import { MOTIF_CONCEPT, type Motif, type MotifEvent } from '../games/motifs';
import { needsRefresh } from '../learn/curriculum';

export type Act = 1 | 2 | 3;
export type Who = 'pip' | 'orr' | 'ada' | 'fen' | 'bell' | 'kit' | 'guest';
export type Costume = 'courier' | 'explorer' | 'diver';

export interface StopDef {
  place: string;
  who: Who;
  /** Who else is there (the last stops are reunions). */
  with?: Who;
  act: Act;
  /** Said on Today while this is the next stop: where the pawn is, never a lesson. */
  line: string;
}

export const ACTS: Record<Act, { name: string; costume: Costume }> = {
  1: { name: 'Home Valley', costume: 'courier' },
  2: { name: 'Dusk Coast', costume: 'explorer' },
  3: { name: 'The Upstream Sea', costume: 'diver' },
};

export const PEOPLE: Record<Who, { name: string; role: string }> = {
  pip: { name: 'Pip', role: 'the crow' },
  orr: { name: 'Orr', role: 'the tollkeeper' },
  ada: { name: 'Ada', role: 'the lamplighter' },
  fen: { name: 'Fen', role: 'the ferryman' },
  bell: { name: 'Bell', role: 'the lighthouse keeper' },
  kit: { name: 'Kit', role: 'the locksmith' },
  guest: { name: 'The Quiet Guest', role: '' },
};

/** The twelve stops (the season approved on 13 December 2026). */
export const STOPS: StopDef[] = [
  { place: 'The kitchen', who: 'pip', act: 1, line: 'The mill wheel ran backwards this morning.' },
  { place: 'Mill Bridge', who: 'orr', act: 1, line: 'Orr is at the bridge with his ledger.' },
  { place: 'Pine Pass', who: 'ada', act: 1, line: 'Ada is lighting the lamps up the pass.' },
  { place: 'The locks', who: 'fen', act: 1, line: 'The river climbs the locks. Fen has the ferry ready.' },
  { place: 'Headland', who: 'bell', act: 2, line: 'The river reached the top and kept going.' },
  { place: 'Drowned city', who: 'kit', act: 2, line: 'Kit has a key for every door in the city.' },
  { place: 'Moon Gate', who: 'guest', act: 2, line: 'Someone is waiting at the gate.' },
  { place: 'The last door', who: 'kit', act: 3, line: 'Through the gate, your bridge hangs upside down.' },
  { place: 'Inland beacon', who: 'bell', with: 'ada', act: 3, line: 'Bell and Ada keep the beacon lit.' },
  { place: 'The passenger', who: 'fen', act: 3, line: 'Fen is rowing on a sea above the hills.' },
  { place: 'Mill Bridge again', who: 'orr', act: 3, line: 'Back over Mill Bridge, from the other side.' },
  { place: 'The kitchen table', who: 'pip', with: 'guest', act: 3, line: 'The kitchen table, and a letter to answer.' },
];

/**
 * The course's topics shared out over the stops in course order: two each, and the topics left
 * over go one each to the last stops (later stops are longer, as the story is).
 */
export function stopTopics<T>(topics: T[], stops = STOPS.length): T[][] {
  const base = Math.floor(topics.length / stops);
  const extra = topics.length % stops;
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < stops; i++) {
    const n = base + (i >= stops - extra ? 1 : 0);
    out.push(topics.slice(at, at + n));
    at += n;
  }
  return out;
}

export interface Letter {
  motif: Motif;
  conceptId: string;
  date: string;
  timeClass: string;
  opponentRating: number | null;
}

export interface StopState extends StopDef {
  index: number;
  topics: ConceptStatus[];
  /** Every topic here read. */
  walked: boolean;
  /** Topics here with their test passed (as the course counts them learned). */
  lights: number;
  letters: Letter[];
}

export interface WorldState {
  stops: StopState[];
  /** The stop the pawn is at: the first not walked (the last when all are). */
  here: number;
  /** Every stop walked. */
  home: boolean;
  /** Someone new to chess with the rules not yet read: the pawn is still at the door. */
  doorstep: boolean;
  road: number;
  lights: number;
  letters: number;
  act: Act;
}

export const lit = (s: ConceptStatus, now: number) => s.stage === 'demonstrated' && !(needsRefresh(s, now) && s.lastCheck && !s.lastCheck.passed);
const read = (s: ConceptStatus) => s.stage === 'taught' || s.stage === 'demonstrated';

/** The world as it stands, from the topics' statuses and (if any) his games' motif events. */
export function worldState(statuses: ConceptStatus[], events: MotifEvent[] = [], now: number = Date.now(), newToChess = false): WorldState {
  const course = statuses.filter((s) => !s.concept.audience).sort((a, b) => a.concept.order - b.concept.order);
  const groups = stopTopics(course);
  const taughtAt = new Map(course.map((s) => [s.concept.id, s.taughtAt]));
  const letters = new Map<string, Letter[]>();
  for (const e of events) {
    if (e.side !== 'for' || !e.taken) continue;
    const conceptId = MOTIF_CONCEPT[e.motif];
    const at = conceptId ? taughtAt.get(conceptId) : null;
    if (!conceptId || at == null) continue;
    // A game played after the topic was read: the date is the game's own (local) day.
    if (Date.parse(`${e.game.endDate}T23:59:59`) < at) continue;
    const list = letters.get(conceptId) ?? [];
    list.push({ motif: e.motif, conceptId, date: e.game.endDate, timeClass: e.game.timeClass, opponentRating: e.game.opponentRating });
    letters.set(conceptId, list);
  }
  const stops: StopState[] = STOPS.map((def, index) => {
    const topics = groups[index] ?? [];
    return {
      ...def,
      index,
      topics,
      // The road follows the lessons on the device, which the planner teaches in order before any
      // that is only linked: a linked topic waits behind them all and would hold the pawn back for
      // weeks (the owner read 17 topics and stood at Stop 5, whose two topics are linked). Linked
      // topics are still needed to come home; a topic with no lesson at all is never needed.
      walked: topics.length > 0 && topics.filter((t) => t.offlineLesson).every(read),
      lights: topics.filter((s) => lit(s, now)).length,
      letters: topics.flatMap((s) => letters.get(s.concept.id) ?? []).sort((a, b) => a.date.localeCompare(b.date)),
    };
  });
  const firstOpen = stops.findIndex((s) => !s.walked);
  const home = firstOpen === -1 && course.every((s) => !s.hasAnyLesson || read(s));
  const here = firstOpen === -1 ? stops.length - 1 : firstOpen;
  const rules = statuses.filter((s) => s.concept.audience);
  return {
    stops,
    here,
    home,
    doorstep: newToChess && rules.some((s) => !read(s)),
    road: home ? stops.length : firstOpen === -1 ? stops.length - 1 : firstOpen,
    lights: stops.reduce((n, s) => n + s.lights, 0),
    letters: stops.reduce((n, s) => n + s.letters.length, 0),
    act: stops[here]!.act,
  };
}

const MOTIF_WORDS: Record<Motif, string> = { hanging: 'a loose piece', fork: 'a fork', pin: 'a pin', discovered: 'a discovered attack', mate: 'a mate', other: 'a chance' };

/** A letter as one line: what was taken, in what game, and when. Facts only. */
export function letterLine(l: Letter): string {
  const d = new Date(`${l.date}T12:00:00`);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `You took ${MOTIF_WORDS[l.motif]} in a ${l.timeClass} game${l.opponentRating ? ` against a ${l.opponentRating}` : ''}, ${day}.`;
}

/** The day's crossing: the ferry is the day as planned; the bridge aims its practice higher. */
export type Route = 'ferry' | 'bridge';
export const ROUTE_KEY = 'world.route';
/** The crossing as kept: the day it was chosen for (owner, 14 December: asked every day). */
export interface KeptRoute { route: Route; date: string }
/** Today's crossing: the one chosen today, else the ferry. A choice kept before it had a date (a bare string) is a past day's. */
export function routeToday(kept: unknown, today: string): Route {
  const k = kept as Partial<KeptRoute> | null | undefined;
  return k && typeof k === 'object' && k.date === today && (k.route === 'bridge' || k.route === 'ferry') ? k.route : 'ferry';
}
/**
 * How much higher the bridge aims new practice positions, in rating points: one step of the
 * ladder down (DOWN, ../puzzles/ladder.ts), so one miss on the bridge brings the next position
 * back to where the ferry would have aimed it. The test and the checks keep their own difficulty.
 */
export const BRIDGE_SHIFT = 100;
export const routeShift = (r: Route | undefined) => (r === 'bridge' ? BRIDGE_SHIFT : 0);
