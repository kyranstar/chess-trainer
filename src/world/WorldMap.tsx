/**
 * The map (ADR-106): the season as one river, the pawn where the course has got to, and under it
 * the three things the river counts, each from the course itself. At the end of the season, the
 * pawn's promotion and the way home.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useLayoutEffect, useRef } from 'react';
import { useDb } from '../app/store';
import { getMeta, setMeta } from '../db/db';
import { Homecoming, Lantern, LetterMark, Promoted, type Promotion, RiverMap } from './Art';
import { ART } from './art.gen';
import { letterLine, type WorldState } from './season';

const PROMOTION_KEY = 'world.promotion';
const PIECES: { id: Promotion; name: string }[] = [
  { id: 'N', name: 'Knight' }, { id: 'B', name: 'Bishop' }, { id: 'R', name: 'Rook' }, { id: 'Q', name: 'Queen' },
];

export function WorldMap({ world }: { world: WorldState }) {
  const db = useDb();
  const box = useRef<HTMLDivElement>(null);
  const promotion = useLiveQuery(async () => (await getMeta<Promotion>(db, PROMOTION_KEY)) ?? null, [db]);
  // Open on the pawn: the river is read bottom to top, and the window starts where he is.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = ART.mapStops[world.here]!.y / 1000;
    el.scrollTop = Math.max(0, at * el.scrollHeight - el.clientHeight / 2);
  }, [world.here]);
  const letters = world.stops.flatMap((s) => s.letters.map((l) => ({ l, place: s.place }))).reverse();
  return (
    <section className="world-map" data-testid="world-map" data-road={world.road} data-lights={world.lights} data-letters={world.letters}>
      {world.home && (
        <div className="world-finale" data-testid="world-finale">
          {promotion ? <Homecoming piece={promotion} /> : (
            <>
              <p className="world-stop">The kitchen table</p>
              <h2>What does your pawn become?</h2>
              <div className="promotion-pick" role="group" aria-label="What your pawn becomes">
                {PIECES.map((p) => (
                  <button key={p.id} type="button" className="promotion" data-testid={`promote-${p.id}`} onClick={() => void setMeta(db, PROMOTION_KEY, p.id)}>
                    <Promoted piece={p.id} size={58} />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div className="river-window" ref={box}>
        <RiverMap world={world} />
      </div>
      <div className="world-counts" data-testid="world-counts">
        <div><strong data-testid="count-road">{world.road}</strong><span>of {world.stops.length} stops</span></div>
        <div><Lantern lit={world.lights > 0} /><strong data-testid="count-lights">{world.lights}</strong><span>{world.lights === 1 ? 'light' : 'lights'}: tests passed</span></div>
        <div><LetterMark /><strong data-testid="count-letters">{world.letters}</strong><span>{world.letters === 1 ? 'letter' : 'letters'}: used in your games</span></div>
      </div>
      {letters.length > 0 && (
        <details className="world-letters" data-testid="world-letters">
          <summary>{letters.length === 1 ? 'The letter' : `The ${letters.length} letters`}</summary>
          <ul>{letters.map(({ l, place }, i) => <li key={i}><LetterMark size={18} /><span>{letterLine(l)} <span className="muted">{place}</span></span></li>)}</ul>
        </details>
      )}
    </section>
  );
}
