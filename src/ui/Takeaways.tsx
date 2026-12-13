/**
 * How a stretch of practice went, as things to take from it (owner, 2026-12-01, on the table
 * behind "See all 15 answers": "still dense and confusing, i'd like easier takeaways with
 * better flow"). It reads top to bottom: how much was right; each kind of position with a
 * bar; where most was missed and what went well, in a line each; the missed puzzles, each a
 * link to look at again. The numbers are the same as before (src/schedule/mix.ts, runSummary).
 */
import { href } from '../app/router';
import { THEMES } from '../content';
import type { Attempt } from '../db/types';
import { runSummary } from '../schedule/mix';

interface Row { id: string; label: string; k: number; n: number; unit: string; sub?: string }

export function takeawayRows(attempts: Attempt[]): Row[] {
  const s = runSummary(attempts);
  const m = s.moves;
  const sound = m.best + m.good + m.inaccuracy;
  const rated = sound + m.mistake + m.blunder;
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '');
  return [
    { id: 'puzzles', label: 'New puzzles', k: s.puzzles.right, n: s.puzzles.n, unit: 'solved first try' },
    { id: 'moves', label: 'Your own moves', k: sound, n: rated, unit: 'sound', sub: [part(m.mistake, 'mistake', 'mistakes'), part(m.blunder, 'blunder', 'blunders')].filter(Boolean).join(', ') },
    { id: 'questions', label: 'Questions from your games', k: s.questions.right, n: s.questions.n, unit: 'right' },
    { id: 'missed', label: 'Moves you had missed', k: s.missed.right, n: s.missed.n, unit: 'found' },
    { id: 'playouts', label: 'Play-outs from your games', k: s.playouts.right, n: s.playouts.n, unit: 'with six safe moves' },
    { id: 'openings', label: 'Openings from move 1', k: s.openings.right, n: s.openings.n, unit: 'with no big error' },
    { id: 'reviews', label: 'Seen before', k: s.reviews.right, n: s.reviews.n, unit: 'remembered' },
  ].filter((r) => r.n > 0);
}

/** Where most was missed and what was all right: said only for a kind with at least two answers. */
export function takeawayLines(rows: Row[]): { weakest: Row | null; clean: Row[] } {
  const enough = rows.filter((r) => r.n >= 2);
  const weakest = enough.filter((r) => r.k / r.n < 0.6).sort((a, b) => a.k / a.n - b.k / b.n || b.n - a.n)[0] ?? null;
  return { weakest, clean: enough.filter((r) => r.k === r.n) };
}

export function Takeaways({ attempts }: { attempts: Attempt[] }) {
  const s = runSummary(attempts);
  const rows = takeawayRows(attempts);
  if (s.scored === 0 && rows.length === 0) return <p className="metric-empty" data-testid="run-summary">Nothing answered yet.</p>;
  const { weakest, clean } = takeawayLines(rows);
  const missedPuzzles = attempts.filter((a) => a.exerciseKind === 'puzzle' && a.outcome === 'fail').slice(0, 5);
  const fromGames = attempts.filter((a) => (a.exerciseKind === 'own-move' || a.exerciseKind === 'sense' || a.exerciseKind === 'own-game' || a.exerciseKind === 'playout' || a.exerciseKind === 'opening-run') && a.outcome === 'fail').length;
  return (
    <div className="takeaways" data-testid="run-summary">
      {s.scored > 0 && (
        <div className="take-head">
          <p data-testid="run-overall"><strong>{s.passed} of {s.scored}</strong> right</p>
          <span className="take-bar is-big" aria-hidden="true"><i style={{ width: `${(100 * s.passed) / s.scored}%` }} /></span>
        </div>
      )}
      <ul className="take-rows">
        {rows.map((r) => (
          <li key={r.id} data-testid={`take-${r.id}`}>
            <span className="take-label">{r.label}{r.sub && <small>{r.sub}</small>}</span>
            <span className="take-count" data-testid={r.id === 'puzzles' ? 'summary-unseen' : undefined}>{r.k} of {r.n} {r.unit}</span>
            <span className="take-bar" aria-hidden="true"><i style={{ width: `${(100 * r.k) / r.n}%` }} /></span>
          </li>
        ))}
      </ul>
      {(weakest || clean.length > 0) && (
        <ul className="take-lines" data-testid="take-lines">
          {weakest && <li className="is-weak">Most missed: {weakest.label.toLowerCase()}.</li>}
          {clean.map((r) => <li key={r.id} className="is-clean">All right: {r.label.toLowerCase()}.</li>)}
        </ul>
      )}
      {(missedPuzzles.length > 0 || fromGames > 0) && (
        <div className="take-again" data-testid="take-again">
          <p className="take-title">To look at again</p>
          <ul>
            {missedPuzzles.map((a) => {
              const theme = a.themes.map((t) => THEMES[t]?.name).find(Boolean);
              return <li key={a.uuid}><a href={href(`progress/position/${a.uuid}`)}>{theme ?? 'A puzzle'}{a.rating ? <small>rated {a.rating}</small> : null}<span className="chev" aria-hidden>›</span></a></li>;
            })}
          </ul>
          {fromGames > 0 && <p className="muted small">{fromGames} position{fromGames === 1 ? '' : 's'} from your games.</p>}
        </div>
      )}
    </div>
  );
}
