import { useEffect, useState } from 'react';
import { positionFromFen, sanOf, applyUci } from '../chess/rules';
import type { Attempt } from '../db/types';
import { at, MAIA, type MaiaCurve, type MaiaCurves, type MaiaKind, pct, roundRating } from '../puzzles/maia';
import { loadMaiaCurves } from '../puzzles/maiaPack';
import type { Puzzle } from '../puzzles/types';
import { usePool } from '../app/store';
import { PuzzlePlayer } from './PuzzlePlayer';

/** Maia's curves, once loaded; null when they are not on the device. */
export function useMaiaCurves(): MaiaCurves | null | undefined {
  const [c, setC] = useState<MaiaCurves | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadMaiaCurves().then((x) => live && setC(x));
    return () => {
      live = false;
    };
  }, []);
  return c;
}

export type MaiaPick = { puzzle: Puzzle; curve: MaiaCurve; kind: MaiaKind; rating: number; ratings: number[] };

/** The wrong move in the notation he reads, from the position the solver faces. */
function wrongSan(p: Puzzle, uci: string): string {
  try {
    const pos = applyUci(positionFromFen(p.fen), p.moves.split(' ')[0]!);
    return sanOf(pos, uci);
  } catch {
    return uci;
  }
}

/**
 * The curve after the answer (ADR-113): how often players of each rating play the answer, and
 * the common wrong move, with his rating marked. One line of numbers, no advice.
 */
export function MaiaCurveCard({ pick }: { pick: MaiaPick }) {
  const { curve, kind, rating, ratings, puzzle } = pick;
  const W = 300;
  const H = 96;
  const L = 30;
  const R = 10;
  const T = 8;
  const B = 18;
  const x0 = ratings[0]!;
  const x1 = ratings[ratings.length - 1]!;
  const sx = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const sy = (y: number) => T + (1 - y) * (H - T - B);
  const path = (ys: number[]) => ratings.map((r, i) => `${i ? 'L' : 'M'}${sx(r).toFixed(1)},${sy(ys[i]!).toFixed(1)}`).join(' ');
  const you = Math.min(x1, Math.max(x0, rating));
  const alt = curve.alt && curve.a ? wrongSan(puzzle, curve.alt) : null;
  const up = rating + (kind === 'step-up' ? MAIA.REACH : MAIA.MISTAKE_DROP_AT);
  const line =
    kind === 'step-up'
      ? `Found by ${pct(at(ratings, curve.s, rating))} of players at ${roundRating(rating)}, ${pct(at(ratings, curve.s, up))} at ${roundRating(up)}.`
      : `${alt} is played by ${pct(at(ratings, curve.a!, rating))} of players at ${roundRating(rating)}, ${pct(at(ratings, curve.a!, up))} at ${roundRating(up)}.`;
  return (
    <div className="maia-card" data-testid="maia-curve" data-kind={kind}>
      <p data-testid="maia-line">{line}</p>
      <div className="ch">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`How often players of each rating play the answer${alt ? ` and ${alt}` : ''}`} className="ch-svg">
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} className="ch-grid" />
              <text x={L - 4} y={sy(t) + 4} className="ch-axis" textAnchor="end">{pct(t)}</text>
            </g>
          ))}
          <text x={L} y={H - 3} className="ch-axis">{x0 <= 1000 ? 'under 1100' : x0}</text>
          <text x={W - R} y={H - 3} className="ch-axis" textAnchor="end">2000+</text>
          <g className="ch-marker">
            <line x1={sx(you)} x2={sx(you)} y1={T - 4} y2={H - B} />
            <text x={sx(you) + 3} y={T + 4} className="ch-tick">you</text>
          </g>
          <path d={path(curve.s)} className="maia-right" />
          {curve.a && <path d={path(curve.a)} className="maia-wrong" />}
        </svg>
      </div>
      <p className="muted small">
        <span className="maia-key is-right" aria-hidden /> The answer{alt ? <> · <span className="maia-key is-wrong" aria-hidden /> {alt}</> : null} · Maia-2, rapid
      </p>
    </div>
  );
}

/** One Maia puzzle in the day's practice (ADR-113). */
export function MaiaTurn({ pick, sessionId, onAttempt, onDone }: { pick: MaiaPick; sessionId: string; onAttempt: (a: Attempt) => void; onDone: () => void }) {
  const pool = usePool();
  if (!pool) return <p className="muted">Loading positions</p>;
  return (
    <PuzzlePlayer
      key={pick.puzzle.id}
      puzzle={pick.puzzle}
      context="apply"
      conceptId={null}
      sessionId={sessionId}
      packVersion={pool.version}
      allowHints
      maia={pick.kind}
      // Nothing said before the move: what the position is about is said after the answer (ADR-054).
      after={<MaiaCurveCard pick={pick} />}
      onRecorded={onAttempt}
      onNext={onDone}
    />
  );
}
