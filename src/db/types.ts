import type { PackManifest, Puzzle } from '../puzzles/types';

/** Where in the product an attempt happened. */
/** `warmup`: the two easy positions that open a day with reviews (ADR-108); never a measure of him (see `measures`). */
export type AttemptContext = 'review' | 'apply' | 'test' | 'practice' | 'check' | 'lesson' | 'diagnostic' | 'warmup';
export type Outcome = 'success' | 'fail' | 'assisted' | 'skipped';
export type ExerciseKind = 'puzzle' | 'lesson-try' | 'opening' | 'own-game' | 'endgame' | 'sense' | 'own-move' | 'playout' | 'opening-run';

/**
 * Immutable record of one presentation of one exercise. Never updated or deleted.
 *  - success : solved with no wrong move and no hint
 *  - fail    : first error was a wrong move
 *  - assisted: a hint or the solution was shown before the outcome was decided
 *  - skipped : left before any move; excluded from every accuracy denominator
 */
export interface Attempt {
  uuid: string;
  deviceId: string;
  sessionId: string | null;
  context: AttemptContext;
  exerciseId: string; // "lichess:<id>" | "lesson:<lessonId>:<step>"
  exerciseKind: ExerciseKind;
  contentVersion: string; // "<packId>@<version>" | "<lessonId>@<revision>"
  conceptId: string | null; // concept the task was scheduled under, if any
  themes: string[];
  rating: number | null;
  ts: number; // UTC ms when the outcome was decided
  tzOffsetMin: number; // local offset at the time, minutes east of UTC
  elapsedMs: number;
  firstMove: string | null;
  played: string[];
  mistakes: number;
  hints: number;
  outcome: Outcome;
  acceptedAlternative: boolean;
  /**
   * Opening recall only: when the move played was not the repertoire move, what the engine
   * evidence says about it. A sound alternative is recorded as such, not as a blunder.
   */
  altVerdict?: 'sound' | 'weaker' | 'unknown';
  /**
   * Asked with the topic's name, right after its lesson (ADR-083): kept, shown in the day's
   * summary, never counted toward the level, the ladder or a topic's evidence.
   */
  named?: true;
  /** Asked as a Maia puzzle in practice (ADR-113): which kind. */
  maia?: 'step-up' | 'common-mistake';
  /** No earlier attempt at this exercise existed on this device. */
  fresh: boolean;
  /** The exercise was in the spaced-review queue and due when shown. */
  scheduledReview: boolean;
  /** Days since the previous attempt at this exercise (null when fresh). */
  daysSinceLast: number | null;
  schedulerVersion: string;
  /** The app version the answer was given in (ADR-094); absent on answers before it. */
  app?: string;
}

export type AttemptDraft = Omit<Attempt, 'uuid' | 'deviceId' | 'fresh' | 'scheduledReview' | 'daysSinceLast' | 'schedulerVersion' | 'tzOffsetMin' | 'app'>;

export type LessonEventType =
  | 'local-started'
  | 'local-completed'
  | 'link-opened' // NOT completion evidence
  | 'link-marked-done' // the learner says they finished the external lesson
  | 'check-passed'
  | 'check-failed';

export interface LessonEvent {
  uuid: string;
  deviceId: string;
  ts: number;
  tzOffsetMin: number;
  conceptId: string;
  lessonId: string | null; // local lesson id
  url: string | null; // external link
  type: LessonEventType;
  detail?: { correct: number; total: number; attemptUuids: string[]; rubric: string };
}

/** Derived, rebuildable from attempts (see schedule/review.ts). */
export interface ReviewState {
  /** What the schedule is kept under: the exercise id, or `pos:<game>:<ply>` for a position from the learner's own games. */
  itemId: string;
  /** For an own-game position: the exercise to ask it as (the form it was last answered in). */
  ask?: string;
  algo: string;
  due: number;
  card: SerializedCard;
  lastAttemptUuid: string;
  /**
   * Out of active review: 'graduated' after a successful recall two weeks or more later,
   * 'set-aside' after repeated misses. The history is kept; a later miss of a graduated item
   * brings it back. 'gone': its content is not on this device any more (a puzzle left out of
   * a newer pack, a repertoire move since replaced), found when it came up for review; it is
   * not offered again, and an answer recorded for it later puts it back.
   */
  retired?: 'graduated' | 'set-aside' | 'gone';
  /** Successful answers in a row, counting back from the last one (ADR-085). Absent on states built before. */
  streak?: number;
}

export interface SerializedCard {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: number | null;
}

export type StudyBlockKind = 'review' | 'learn' | 'apply' | 'test';
/** 'play' and 'reflect' belong to play-day sessions. */
export type BlockKind = StudyBlockKind | 'play' | 'reflect';
export type BlockStatus = 'pending' | 'active' | 'done' | 'skipped';

export interface SessionBlock {
  kind: BlockKind;
  budgetSec: number;
  spentSec: number;
  status: BlockStatus;
  conceptId: string | null;
  /** Why this block has this content, shown to the learner. */
  reason: string;
  /** Honest note when planned content is unavailable (e.g. linked course while offline). */
  notice: string | null;
  attemptUuids: string[];
  /** Practice: the day's lesson topic asked by name, from easy (ADR-083). Absent on older days. */
  topic?: true;
  /** Lesson: a topic already learned is back, on the evidence named in `notice` (ADR-083 §6a). */
  comeback?: 'test' | 'games';
  /**
   * Review and practice that end on a count of positions, not on the clock (ADR-085): how many
   * the part asks. Absent on days planned before, which keep their clock.
   */
  positions?: number;
  /** How many of `positions` were answered. */
  positionsDone?: number;
  /**
   * The warm-up (ADR-108): the day's reviews, of which the warm-up asks one and the practice the
   * rest, one after each of its positions. Absent on days planned before, whose review part asks
   * all of them in a row.
   */
  reviews?: number;
  /** Practice: the positions left over from the day before, asked first (ADR-085). */
  carry?: true;
}

export interface SessionRecord {
  id: string;
  /** Absent on sessions written before play days existed; treat as 'study'. */
  kind?: 'study' | 'play';
  date: string; // local YYYY-MM-DD
  createdAt: number;
  updatedAt: number;
  budgetMin: number;
  plannerVersion: string;
  status: 'active' | 'done';
  blocks: SessionBlock[];
  /** Closed with "Enough for today" before every part was done (ADR-070). Such a day counts as trained only by its answers. */
  endedEarly?: boolean;
  /** The crossing chosen for the day (ADR-106): absent or 'ferry' is the day as planned; 'bridge' aims its practice higher. */
  route?: 'ferry' | 'bridge';
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface PackRow {
  id: string;
  manifest: PackManifest;
  installedAt: number;
}

export type PuzzleRow = Puzzle & { packId: string };

/** A game the learner played and logged by hand. Self-reported; nothing here is engine analysis. */
export interface GameJournalEntry {
  id: string;
  deviceId: string;
  ts: number;
  tzOffsetMin: number;
  updatedAt: number;
  sessionId: string | null;
  site: 'chess.com' | 'lichess' | 'over-the-board' | 'other';
  timeClass: 'rapid' | 'blitz' | 'daily' | 'other';
  timeControl: string;
  color: 'white' | 'black' | null;
  result: 'win' | 'draw' | 'loss' | null;
  /** Link to the game, pasted by the learner. Never fetched by the app. */
  url: string | null;
  /** The learner's own words. */
  turningPoint: string;
  nextTime: string;
  /** Rating shown by the site after the game, typed in by the learner. */
  ratingAfter: number | null;
}
export type GameJournalDraft = Omit<GameJournalEntry, 'id' | 'deviceId' | 'tzOffsetMin' | 'updatedAt'>;
