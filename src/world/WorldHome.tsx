/**
 * The Upstream Sea on Today (ADR-106): the place the pawn is at, torn off into the page; the
 * day's crossing (ferry or bridge); and the arrival at dusk when the day is done.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useMemo } from 'react';
import type { Learner } from '../app/store';
import { useDb } from '../app/store';
import { getMeta, setMeta } from '../db/db';
import { motifEvents } from '../games/motifs';
import type { GameRecord } from '../games/types';
import { Crossing, Scene } from './Art';
import { PEOPLE, type Route, type KeptRoute, ROUTE_KEY, routeToday, type WorldState, worldState } from './season';
import { localDate } from '../schedule/session';

/** The world as it stands for this learner. */
export function useWorld(learner: Learner, games: GameRecord[] | undefined, now: number): WorldState {
  const events = useMemo(() => {
    try {
      return motifEvents((games ?? []).filter((g) => g.analysis));
    } catch {
      return [];
    }
  }, [games]);
  return useMemo(() => worldState(learner.statuses, events, now, learner.newToChess), [learner.statuses, events, now, learner.newToChess]);
}

export const personName = (w: WorldState) => {
  const s = w.stops[w.here]!;
  const p = PEOPLE[s.who];
  return p.role ? `${p.name} ${p.role}` : p.name;
};

/** Where the pawn is: "Stop 2 of 12 · Mill Bridge", or the door for someone still on the rules. */
export function stopLabel(w: WorldState): string {
  if (w.doorstep) return 'The kitchen door';
  if (w.home) return 'Home';
  return `Stop ${w.here + 1} of ${w.stops.length} · ${w.stops[w.here]!.place}`;
}

/** The scene at the top of Today, and the page torn from it with the day's head (greeting, account) on it. */
export function WorldHead({ world, children }: { world: WorldState; children: ReactNode }) {
  const stop = world.stops[world.here]!;
  const line = world.doorstep ? 'The courier’s cap is by the door.' : world.home ? 'Home again, at the kitchen table.' : stop.line;
  return (
    <div className="world-head" data-testid="world-head" data-stop={world.here + 1}>
      <Scene act={world.act} when="today" who={world.doorstep ? null : stop.who} label={`${stopLabel(world)}. ${personName(world)}.`} />
      <div className="world-sheet">
        {children}
        <div className="world-where">
          <p className="world-stop" data-testid="world-stop">{stopLabel(world)}</p>
          <p className="world-line" data-testid="world-line">{line}</p>
        </div>
      </div>
    </div>
  );
}

/** The crossing chosen for today's training, kept on this device for the day: each new day starts on the ferry (owner, 14 December). */
export function useRoute(): [Route | undefined, (r: Route) => void] {
  const db = useDb();
  const today = localDate(Date.now());
  const route = useLiveQuery(async () => routeToday(await getMeta<unknown>(db, ROUTE_KEY), today), [db, today]);
  return [route, (r: Route) => void setMeta(db, ROUTE_KEY, { route: r, date: localDate(Date.now()) } satisfies KeptRoute)];
}

/** Two cards: the ferry (the day as it is) and the bridge (the same parts, its practice harder). */
export function RouteChoice({ value, onChange }: { value: Route; onChange: (r: Route) => void }) {
  const options: { id: Route; title: string; sub: string }[] = [
    { id: 'ferry', title: 'Take the ferry', sub: 'Steady' },
    { id: 'bridge', title: 'Cross the bridge', sub: 'Harder practice' },
  ];
  return (
    <div className="route-choice" role="radiogroup" aria-label="How to cross today" data-testid="route-choice" data-route={value}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`route${value === o.id ? ' is-on' : ''}`} data-testid={`route-${o.id}`} onClick={() => onChange(o.id)}>
          <Crossing kind={o.id} />
          <span className="route-title">{o.title}</span>
          <span className="route-sub">{o.sub}</span>
        </button>
      ))}
    </div>
  );
}

/** The day done: the same place at dusk, a lantern lit if a test was passed today. */
export function Arrival({ world, lit }: { world: WorldState; lit: boolean }) {
  const stop = world.stops[world.here]!;
  return (
    <div className="world-head is-arrival" data-testid="world-arrival" data-lit={lit}>
      <Scene act={world.act} when="done" who={world.doorstep ? null : stop.who} lamp={lit ? 'lit' : 'dark'} label={`Evening at ${world.doorstep ? 'the kitchen door' : stop.place}${lit ? ', a lantern lit' : ''}.`} />
    </div>
  );
}
