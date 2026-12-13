/**
 * The pieces of the home screen that show how a person is doing (ADR-069): the run of days
 * with this week, and three tiles (puzzle level, course, rating in real games). Each of the
 * four signals has one colour wherever it appears (see ACCENTS in ./looks.ts); a tile's number
 * is the only bold thing in it, and its label is small, so headings and numbers do not compete.
 */
import { isAdminLike } from '../account/role';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { href } from '../app/router';
import { type Learner, useDb } from '../app/store';
import { courseSize } from '../content';
import type { GameRecord } from '../games/types';
import { learnedCount } from '../learn/labels';
import { levelBefore } from '../metrics/metrics';
import { rapidRows } from '../progress/series';
import { type Streak, streakOf, trainedDays, weekOf } from '../progress/streak';

/** The days that count as trained, read from the answers and the sessions; undefined while loading. */
export function useTrainedDays(learner: Learner): Set<string> | undefined {
  const db = useDb();
  const sessions = useLiveQuery(() => db.sessions.toArray(), [db]);
  return useMemo(() => (sessions ? trainedDays(learner.attempts, sessions) : undefined), [sessions, learner.attempts]);
}

const Tick = ({ size = 13 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

const DAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** This week, Monday to Sunday: a tick on a day trained, a ring on today while it is open. */
export function WeekRow({ days, now, big = false }: { days: Set<string>; now: number; big?: boolean }) {
  const week = weekOf(days, now);
  const said = week.flatMap((d, i) => (d.done ? [DAY_NAME[i]!] : [])).join(', ');
  const rested = week.flatMap((d, i) => (d.rest ? [DAY_NAME[i]!] : [])).join(', ');
  return (
    <div className={`week${big ? ' is-big' : ''}`} role="img" data-testid="week" data-done={week.filter((d) => d.done).length}
      aria-label={`This week: ${said ? `${said} trained` : 'no day trained yet'}${rested ? `; ${rested} a rest day` : ''}${week.some((d) => d.today && !d.done) ? '; today is open' : ''}`}>
      {week.map((d) => (
        <span key={d.date} className={`week-day${d.done ? ' is-done' : ''}${d.rest ? ' is-rest' : ''}${d.today ? ' is-today' : ''}`}>{d.done ? <Tick size={big ? 16 : 13} /> : d.letter}</span>
      ))}
    </div>
  );
}

export const daysInARow = (n: number) => `${n} day${n === 1 ? '' : 's'} in a row`;

/** The run of days as a chip, beside this week. With no run yet it says what starts one. */
export function StreakRow({ days, now }: { days: Set<string>; now: number }) {
  const s: Streak = streakOf(days, now);
  return (
    <div className="streak-row" data-testid="streak" data-current={s.current} data-rest={s.rest}>
      {s.current > 0
        ? (
          <span className="streak-chip">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="var(--streak)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M12 2.5c.8 3.2 4.5 5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-1.6.6-2.7 1.3-3.6.5 1.4 1.4 2 2 2.1C10.3 8 11 5.5 12 2.5z" /></svg>
            {daysInARow(s.current)}
            {/* Rest days held (ADR-092): a whole day missed uses one by itself. */}
            {s.rest > 0 && <span className="streak-rest" data-testid="streak-rest">· {s.rest} rest day{s.rest === 1 ? '' : 's'}</span>}
          </span>
        )
        : <span className="streak-none">{days.size === 0 ? 'Start your run today' : 'Start a new run today'}</span>}
      <WeekRow days={days} now={now} />
    </div>
  );
}

/** A ring filled by a share: the course. */
export function Ring({ done, of, size = 34 }: { done: number; of: number; size?: number }) {
  const c = 2 * Math.PI * 16;
  const part = of > 0 ? Math.min(1, done / of) * c : 0;
  return (
    <svg className="ring" role="img" aria-label={`${done} of ${of} topics learned`} width={size} height={size} viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="16" fill="none" stroke="var(--course-soft)" strokeWidth="6" />
      {part > 0 && <circle cx="20" cy="20" r="16" fill="none" stroke="var(--course)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${part.toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 20 20)" />}
    </svg>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** Monday 00:00 of this week, local. */
const weekStart = (now: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
};

/** The last rated rapid game's rating and what that game changed, or null when there is none. */
export function lastRating(games: GameRecord[] | undefined): { rating: number; change: number | null } | null {
  const rows = rapidRows(games ?? []).filter((r) => r.game.playerRating !== null);
  const last = rows[rows.length - 1];
  return last ? { rating: last.game.playerRating!, change: last.ratingChange } : null;
}

/**
 * Puzzle level, course and (for someone with games) rating: each a link to where it is explained.
 * Today leaves the course out (`course={false}`, ADR-106): the river above it is the course.
 */
export function HomeTiles({ learner, games, now, course = true }: { learner: Learner; games: GameRecord[] | undefined; now: number; course?: boolean }) {
  const week = learner.level.n > 0 ? learner.level.level - levelBefore(learner.attempts, learner.levelStart, weekStart(now)) : 0;
  const learned = learnedCount(learner.statuses);
  const rating = useMemo(() => lastRating(games), [games]);
  return (
    <div className={`tiles${rating && course ? ' is-three' : ''}${!rating && !course ? ' is-one' : ''}`} data-testid="home-tiles">
      <a className="tile" data-testid="tile-level" href={href('progress/more/level')}>
        <span className="tile-label">Puzzle level</span>
        <span className="tile-value is-level">{learner.level.level}</span>
        <span className={`tile-sub${week > 0 ? ' is-up' : ''}`}>{learner.level.n === 0 ? 'your starting level' : week !== 0 ? `${signed(week)} this week` : 'no change this week'}</span>
      </a>
      {course && <a className="tile" data-testid="tile-course" href={href('learn')}>
        <span className="tile-label">Course</span>
        <span className="tile-ring"><Ring done={learned} of={courseSize(isAdminLike())} /><span className="tile-value is-course">{learned}<span className="tile-of"> / {courseSize(isAdminLike())}</span></span></span>
        <span className="tile-sub">topics learned</span>
      </a>}
      {rating && (
        <a className="tile" data-testid="tile-rating" href={href('progress')}>
          <span className="tile-label">Rapid rating</span>
          <span className="tile-value is-games">{rating.rating}</span>
          <span className={`tile-sub${(rating.change ?? 0) > 0 ? ' is-up' : ''}`}>{rating.change === null || rating.change === 0 ? 'last rated game' : `${signed(rating.change)} last game`}</span>
        </a>
      )}
    </div>
  );
}

export { Tick };
