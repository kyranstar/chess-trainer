/**
 * The admin page's charts (ADR-066), in the vocabulary of the Progress charts
 * (src/ui/charts.tsx): plain SVG, no library, the values of a tapped mark in a line under
 * the chart. People per day are bars in two colours, returning at the base and new on top
 * (two series, so a legend; the pair was checked with the dataviz validator on every look's
 * surface); practice per day is one series and needs none.
 */
import { useState } from 'react';
import { Legend } from '../ui/charts';
import type { Cohort, DayCount, FirstVisit } from './dashboard';

const W = 330;
const DAY_MS = 86_400_000;

/** "Nov 30" of a day number. */
export function dayLabel(dayNum: number): string {
  return new Date(dayNum * DAY_MS).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Bars({ days, title, values, classes, label, testid }: {
  days: DayCount[]; title: string; testid: string;
  /** The stacked values of a day, base first. */
  values: (d: DayCount) => number[];
  classes: string[];
  label: (d: DayCount) => string;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const H = 96;
  const B = 16;
  const T = 14;
  const max = Math.max(4, ...days.map((d) => values(d).reduce((a, b) => a + b, 0)));
  const step = W / days.length;
  const bw = Math.max(2, Math.min(16, step - (days.length > 40 ? 1 : 2)));
  const sy = (v: number) => ((H - T - B) * v) / max;
  return (
    <div className="ch" data-testid={testid}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="ch-svg">
        <text x={0} y={10} className="ch-axis">{max}</text>
        <line x1={0} x2={W} y1={T} y2={T} className="ch-grid" strokeDasharray="2 3" />
        <line x1={0} x2={W} y1={H - B} y2={H - B} className="ch-grid" />
        {days.map((d, i) => {
          const x = i * step + (step - bw) / 2;
          let y = H - B;
          const parts = values(d);
          return (
            <g key={d.dayNum}>
              {parts.map((v, k) => {
                if (v <= 0) return null;
                const h = Math.max(1.5, sy(v));
                // A 2px gap of the surface between the two parts of a bar.
                y -= h + (y < H - B ? 2 : 0);
                return <rect key={k} x={x} y={y} width={bw} height={h} rx={Math.min(3, bw / 2, h / 2)} className={classes[k]} />;
              })}
              {pick === i && <rect x={x - 2} y={T} width={bw + 4} height={H - B - T} className="ch-pickbar" />}
              <rect x={i * step} y={0} width={step} height={H} fill="transparent" className="ch-hit" data-day={d.dayNum} onClick={() => setPick(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && setPick(i)} aria-label={label(d)} />
            </g>
          );
        })}
        <text x={0} y={H - 2} className="ch-axis">{dayLabel(days[0]!.dayNum)}</text>
        <text x={W} y={H - 2} className="ch-axis" textAnchor="end">Today</text>
      </svg>
      <p className="ch-readout" aria-live="polite" data-testid={`${testid}-readout`}>{pick === null ? 'Tap a day.' : label(days[pick]!)}</p>
    </div>
  );
}

export function PeopleBars({ days }: { days: DayCount[] }) {
  return (
    <>
      <Bars
        testid="admin-people-chart" days={days} title={`People per day over ${days.length} days, returning and new.`}
        values={(d) => [d.back, d.fresh]} classes={['bar-a', 'bar-new']}
        label={(d) => `${dayLabel(d.dayNum)}: ${plural(d.back + d.fresh, 'person', 'people')}, ${d.fresh} new`}
      />
      <Legend items={[{ swatch: 'bar-sw-a', text: 'Returning' }, { swatch: 'bar-sw-new', text: 'New' }]} />
    </>
  );
}

export function AnswerBars({ days }: { days: DayCount[] }) {
  return (
    <Bars
      testid="admin-answers-chart" days={days} title={`Positions answered per day over ${days.length} days.`}
      values={(d) => [d.answers]} classes={['bar-a']}
      label={(d) => `${dayLabel(d.dayNum)}: ${plural(d.answers, 'position', 'positions')}`}
    />
  );
}

/** "12 of 40, 30%": a share is never shown without its count. */
export function share(n: number, of: number): string {
  return of > 0 ? `${n} of ${of}, ${Math.round((100 * n) / of)}%` : `${n}`;
}

const STEPS: { key: keyof FirstVisit; name: string }[] = [
  { key: 'opened', name: 'Started' },
  { key: 'toured', name: 'Finished the tour' },
  { key: 'answered', name: 'Answered a position' },
  { key: 'finished', name: 'Finished a session' },
  { key: 'signedIn', name: 'Signed in' },
  { key: 'cameBack', name: 'Came back another day' },
];

/** How far a first visit gets: each step with its count, beside the share of those who started (tapped "Try a position" or signed in; someone who leaves on the welcome screen is not counted at all). */
export function FirstVisitSteps({ v }: { v: FirstVisit }) {
  return (
    <ol className="steps" data-testid="admin-first-visit-steps">
      {STEPS.map((s) => (
        <li key={s.key} data-step={s.key}>
          <span className="step-name">{s.name}</span>
          <span className="step-n">{v[s.key]}{s.key !== 'opened' && v.opened > 0 && <span className="muted"> · {Math.round((100 * v[s.key]) / v.opened)}%</span>}</span>
          <span className="step-track" aria-hidden><span className="step-bar" style={{ width: `${v.opened ? (100 * v[s.key]) / v.opened : 0}%` }} /></span>
        </li>
      ))}
    </ol>
  );
}

/** A week of fewer people than this is shown, and marked as too few to read anything into. */
const FEW = 5;

/** Who comes back: a row per week people were first seen in, a column per week after it. Counts in every cell. */
export function CohortTable({ weeks }: { weeks: Cohort[] }) {
  return (
    <table className="cohort" data-testid="admin-cohort-table">
      <thead>
        <tr><th scope="col" style={{ width: '34%' }}>First seen</th><th scope="col">People</th>{[1, 2, 3, 4].map((j) => <th key={j} scope="col">+{j} wk</th>)}</tr>
      </thead>
      <tbody>
        {weeks.map((w) => (
          <tr key={w.weekStart} data-week={w.weekStart}>
            <th scope="row">Week of {dayLabel(w.weekStart)}{w.n > 0 && w.n < FEW && <span className="few">too few to read</span>}</th>
            <td className={w.n ? '' : 'is-empty'}>{w.n || '–'}</td>
            {w.back.map((b, j) => (
              <td key={j} className={b === null || w.n === 0 ? 'is-empty' : ''} style={b !== null && w.n > 0 ? { ['--share' as string]: b / w.n } : undefined} title={b !== null && w.n > 0 ? share(b, w.n) : undefined}>
                {w.n === 0 ? '' : b === null ? '·' : b}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
