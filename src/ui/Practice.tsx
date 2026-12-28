import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { currentRole } from '../account/role';
import { go, href, type Route } from '../app/router';
import { type Learner, useDb, useDueReviews, useNow, usePack, usePool } from '../app/store';
import { CONCEPT_BY_ID, conceptOpenings, conceptThemes, THEMES } from '../content';
import { getMeta } from '../db/db';
import { selectPuzzles } from '../puzzles/select';
import type { Puzzle } from '../puzzles/types';
import { OwnGameRun, useGames } from './Games';
import { KpkRun } from './Kpk';
import { OpeningRecallRun } from './Openings';
import { SenseRun, senseItemsFrom } from './Sense';
import { KPK_DRILLS } from '../endgames/kpk';
import { drillPositions } from '../games/metrics';
import { moveItems, type MoveItem } from '../games/ownmove';
import { ClimbRun } from './Climb';
import { MixRun } from './Mix';
import { climbBest } from '../puzzles/climb';
import { OwnMoveRun } from './OwnMove';
import { ladderAim } from '../puzzles/ladder';
import { conceptPicker, PuzzleStream, ReviewRunner } from './runners';
import { RunFrame } from './Stage';
import { movesToAsk } from '../schedule/position';

const OPENING_NAMES: Record<string, string> = { Italian_Game: 'Italian Game', 'Caro-Kann_Defense': 'Caro-Kann Defence' };

export function PracticeHome({ learner }: { learner: Learner }) {
  const pool = usePool();
  const pack = usePack();
  const now = useNow();
  const due = useDueReviews(learner.reviews, now);
  const games = useGames();
  const db = useDb();
  const username = useLiveQuery(async () => (await getMeta<string>(db, 'chesscom.username')) ?? '', [db]);
  const ownDrills = useMemo(() => (games ? drillPositions(games).length : 0), [games]);
  const moveCount = useMemo(() => (games ? moveItems(games).length : 0), [games]);
  const senseLeft = useMemo(() => {
    if (!games) return null;
    const seen = new Set(learner.attempts.filter((a) => a.exerciseKind === 'sense').map((a) => a.exerciseId));
    return senseItemsFrom(games).filter((i) => i.truth && !seen.has(i.id)).length;
  }, [games, learner.attempts]);
  const climbTop = useMemo(() => climbBest(learner.attempts)?.top ?? null, [learner.attempts]);
  const kpkSeen = useMemo(() => new Set(learner.attempts.filter((a) => a.exerciseKind === 'endgame').map((a) => a.exerciseId)).size, [learner.attempts]);
  const remaining = useMemo(() => {
    const out = new Map<string, number>();
    if (!pool) return out;
    const puzzles = pool.puzzles;
    const count = (key: string, pred: (p: Puzzle) => boolean) =>
      out.set(key, puzzles.reduce((n, p) => n + (pred(p) && !learner.seen.has(p.id) ? 1 : 0), 0));
    for (const s of learner.statuses) {
      const th = conceptThemes(s.concept);
      const op = conceptOpenings(s.concept);
      if (th.length) count(s.concept.id, (p) => th.some((t) => p.themes.includes(t)));
      else if (op.length) count(s.concept.id, (p) => op.some((o) => p.opening?.includes(o)));
    }
    count('theme:long', (p) => p.themes.includes('long'));
    return out;
  }, [pool, learner.seen, learner.statuses]);

  const tactical = learner.statuses.filter((s) => conceptThemes(s.concept).length > 0 && !s.concept.area.includes('endgame') && !s.concept.area.includes('Endgame') && s.concept.id !== 'calc.candidate-moves');
  const endgames = learner.statuses.filter((s) => conceptThemes(s.concept).length > 0 && s.concept.area.toLowerCase().includes('endgame'));
  const openings = learner.statuses.filter((s) => conceptOpenings(s.concept).length > 0);
  const row = (id: string, title: string, meta: string, query: Record<string, string>) => (
    <li key={id}>
      <a href={href('practice/run', query)} data-testid={`practice-${id}`}>
        <span className="concept-name">{title}</span>
        <span className="concept-meta">{meta}</span>
      </a>
    </li>
  );
  // The count of positions left is only worth saying when it is running low.
  const metaFor = (id: string, n: number, k: number) => {
    const left = remaining.get(id) ?? 0;
    // Said only once there is something to say (ADR-066): twenty rows reading "Untested" told a new person nothing.
    return [n === 0 ? '' : `${k} of ${n} solved first try`, left < 50 ? `${left} unseen left` : ''].filter(Boolean).join('; ');
  };

  // The Practice page (ADR-075): one filled block for the one thing to do (a mix the app picks),
  // what is due as a chip beside it, and everything else in groups that fold like Course's.
  // It was 28 links down 3.7 screens. Nothing was taken away.
  const group = (name: string, count: string, open: boolean, body: ReactNode) => (
    <details className="concept-group" data-testid="practice-group" data-group={name} open={open}>
      <summary><h2>{name}</h2><span className="group-count">{count}</span></summary>
      {body}
    </details>
  );
  const ownGames = !(games && games.length === 0);
  return (
    <div className="page course practice" data-testid="practice-home">
      <a className="back" href={href('learn')}>Course</a>
      <h1>Practice</h1>
      {pack?.state !== 'installed' && <p className="note">The practice positions are not installed on this device yet. Connect once to download them.</p>}
      <section className="hero up-next">
        <div className="up-next-text">
          <p className="hero-kicker">The app picks</p>
          <h2>A mix</h2>
          <p className="hero-line">What is due again, {ownGames ? 'your own games, ' : ''}new positions.</p>
        </div>
        <a className="hero-go" data-testid="practice-mix" href={href('practice/run', { mode: 'mix' })}>Just practise</a>
      </section>
      <a className="practice-due" data-testid="practice-review" href={href('practice/run', { mode: 'review' })}>
        <span className="concept-name">Review what is due</span>
        <span className="concept-meta"><strong>{due.length}</strong> due now, {learner.reviews.length} in the queue</span>
      </a>
      <a className="practice-due" data-testid="practice-climb" href={href('practice/run', { mode: 'climb' })}>
        <span className="concept-name">Climb</span>
        <span className="concept-meta">{climbTop !== null ? `Best ${climbTop}` : 'Harder after each solve, until three misses'}</span>
      </a>

      {!ownGames ? (
        // No games on the device: one row saying how they get here, in place of three with nothing behind them (ADR-066).
        username !== undefined && group('From your own games', '', true, (
          <ul className="course-list">
            {username ? (
              <li><span className="concept-row" data-testid="practice-games-wait"><span className="concept-name">Your games are being read</span></span></li>
            ) : (
              <li>
                <a href={href(currentRole() === 'local' ? 'progress/more/data' : 'account')} data-testid="practice-link-games">
                  <span className="concept-name">Practise from your own games</span>
                  <span className="concept-meta">Link Chess.com or Lichess and positions from your games are asked here</span>
                </a>
              </li>
            )}
          </ul>
        ))
      ) : group('From your own games', '3 kinds', true, (
        <ul className="course-list">
          {row('move', 'Your move', games === undefined ? 'Loading' : `Play your move, see what it allows. ${moveCount} position${moveCount === 1 ? '' : 's'}`, { mode: 'move' })}
          {row('sense', 'Is it safe? Is there something to win?', senseLeft === null ? 'Loading' : senseLeft > 0 ? `${senseLeft} unseen` : 'Appears once your games have been fetched and analysed', { mode: 'sense' })}
          {row('own', 'Find the move you missed', games === undefined ? 'Loading' : games.length > 0 ? `${ownDrills} position${ownDrills === 1 ? '' : 's'} where one move was clearly best` : 'Appears once your games have been fetched and analysed', { mode: 'own' })}
        </ul>
      ))}

      {group('Tactics by topic', `${tactical.length + 1} topics`, false, (
        <ul className="course-list">
          {tactical.map((s) => row(s.concept.id, s.concept.title, metaFor(s.concept.id, s.evidence.n, s.evidence.successes), { concept: s.concept.id }))}
          {row('theme-long', 'Three-move solutions', THEMES.long?.description ?? '', { theme: 'long' })}
        </ul>
      ))}

      {group('Openings', `${openings.length + 1}`, false, (
        <ul className="course-list">
          {openings.map((s) => row(s.concept.id, `Tactics from the ${OPENING_NAMES[conceptOpenings(s.concept)[0]!] ?? s.concept.title}`, metaFor(s.concept.id, s.evidence.n, s.evidence.successes), { concept: s.concept.id }))}
          <li>
            <a href={href('practice/openings')} data-testid="practice-openings">
              <span className="concept-name">Opening repertoire</span>
              <span className="concept-meta">The moves you play, recalled on a schedule</span>
            </a>
          </li>
        </ul>
      ))}

      {group('Endgames', `${endgames.length + 1}`, false, (
        <ul className="course-list">
          {endgames.map((s) => row(s.concept.id, s.concept.title, metaFor(s.concept.id, s.evidence.n, s.evidence.successes), { concept: s.concept.id }))}
          {row('kpk', 'King and pawn against king', `Win it or hold it against perfect play. ${KPK_DRILLS.win.length + KPK_DRILLS.hold.length - kpkSeen} unseen starts`, { mode: 'kpk' })}
        </ul>
      ))}
    </div>
  );
}

function OwnMoveRunFromGames({ learner, paceOverride }: { learner: Learner; paceOverride: number | 'run' | null }) {
  const games = useGames();
  const items = useMemo(() => (games ? moveItems(games) : null), [games]);
  // What can be asked is settled when the run opens: answers given in it must not reshuffle it.
  const open = useRef<{ owed: MoveItem[]; fresh: MoveItem[] } | null>(null);
  if (open.current === null && learner.ready && items) open.current = movesToAsk(items, learner.attempts);
  return <OwnMoveRun items={open.current ? items : null} owed={open.current?.owed ?? []} fresh={open.current?.fresh ?? []} pace={paceOverride} onFinished={() => go('practice')} />;
}

export function PracticeRun({ route, learner }: { route: Route; learner: Learner }) {
  const pool = usePool();
  const now = useNow();
  const due = useDueReviews(learner.reviews, now);
  const dueAtStart = useRef<typeof due | null>(null);
  const mode = route.query.get('mode');
  const conceptId = route.query.get('concept');
  const theme = route.query.get('theme');
  const concept = conceptId ? CONCEPT_BY_ID.get(conceptId) : undefined;
  const seed = `practice|${new Date(now).toDateString()}`;
  const [looking, setLooking] = useState(false);
  const [mixCount, setMixCount] = useState(0);
  if (!pool || !learner.ready) return <div className="page"><p className="muted">Loading positions</p></div>;
  if (mode === 'review' && dueAtStart.current === null) dueAtStart.current = due;

  // The bar says where "back" goes; a title is added only when it says something more.
  const title = mode === 'review' ? 'Review' : mode === 'openings' ? 'Recall' : mode === 'own' ? 'Missed moves' : mode === 'kpk' ? 'King and pawn' : mode === 'sense' ? 'Your games' : mode === 'move' ? 'Your move' : mode === 'mix' ? '' : mode === 'climb' ? 'Climb' : concept?.title ?? (theme ? THEMES[theme]?.name : '');
  return (
    <RunFrame testid="practice-run" back={mode === 'openings' ? { href: href('practice/openings'), label: 'Repertoire' } : { href: href('practice'), label: 'Practice' }} title={title}
      side={mode === 'mix' ? <button className="quiet" data-testid="mix-how" aria-label="How is it going?" onClick={() => setLooking(true)}>{mixCount} done</button> : undefined}>
      {mode === 'climb' && <ClimbRun learner={learner} />}
      {mode === 'mix' && <MixRun learner={learner} onFinished={() => go('practice')} looking={looking} onLooked={() => setLooking(false)} onCount={setMixCount} />}
      {mode === 'move' && <OwnMoveRunFromGames learner={learner} paceOverride={route.query.get('pace') === 'run' ? 'run' : route.query.get('pace') ? Number(route.query.get('pace')) : null} />}
      {mode === 'sense' && <SenseRun learner={learner} onFinished={() => go('practice')} />}
      {mode === 'kpk' && <KpkRun learner={learner} onFinished={() => go('practice')} />}
      {mode === 'own' && <OwnGameRun learner={learner} onFinished={() => go('practice')} />}
      {mode === 'openings' && <OpeningRecallRun learner={learner} side={route.query.get('side') === 'black' ? 'black' : 'white'} onFinished={() => go('practice/openings')} />}
      {mode === 'review' && dueAtStart.current && <ReviewRunner due={dueAtStart.current} sessionId={null} onFinished={() => go('practice')} />}
      {concept && (
        <PuzzleStream key={concept.id} pick={conceptPicker(pool.puzzles, concept, ladderAim(learner.level.level, learner.attempts, Date.now()), seed)} context="practice" conceptId={concept.id}
          sessionId={null} allowHints seen={learner.seen} onFinished={() => go('practice')} />
      )}
      {!concept && theme && (
        <PuzzleStream key={theme} context="practice" conceptId={null} sessionId={null} allowHints seen={learner.seen}
          pick={(exclude, i) => selectPuzzles(pool.puzzles, { themes: [theme], ...ladderAim(learner.level.level, learner.attempts, Date.now()), count: 1, exclude, seed: `${seed}|${i}` })[0] ?? null}
          onFinished={() => go('practice')} />
      )}
    </RunFrame>
  );
}
