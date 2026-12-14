/**
 * The world's pictures (ADR-106): the strings drawn by scripts/world-art/gen.py, put together
 * with the person, the pawn and the map's stops that depend on where he is. Every picture is
 * decoration with a text alternative; nothing in it is pressed. When the phone asks for reduced
 * motion the pictures hold still.
 */
import { useEffect, useRef } from 'react';
import { ART } from './art.gen';
import { ACTS, lit as isLit, type Act, type Costume, type StopState, type Who, type WorldState } from './season';

/** Pauses an SVG's animation when the phone asks for reduced motion (SMIL does not follow the CSS media query). */
function useStill<T extends SVGSVGElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      try {
        if (mq.matches) {
          el.setCurrentTime?.(1.2);
          el.pauseAnimations?.();
        } else el.unpauseAnimations?.();
      } catch {
        /* a browser without SVG animation control: nothing moves anyway */
      }
    };
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);
  return ref;
}

const html = (s: string) => ({ __html: s });

export function Person({ who, x, y, s = 1, flip = false }: { who: Who; x: number; y: number; s?: number; flip?: boolean }) {
  return <g transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`} dangerouslySetInnerHTML={html(ART.people[who])} />;
}

export function Pawn({ costume, x, y, s = 1, flip = false }: { costume: Costume; x: number; y: number; s?: number; flip?: boolean }) {
  return <g transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`} dangerouslySetInnerHTML={html(ART.pawn[costume])} />;
}

type SceneName = keyof typeof ART.scene;

/** The place the pawn is at: a scene torn off at the bottom into the page, with the stop's person in it. */
export function Scene({ act, when, who, label, lamp, className = '' }: { act: Act; when: 'today' | 'done'; who: Who | null; label: string; lamp?: 'lit' | 'dark'; className?: string }) {
  const ref = useStill<SVGSVGElement>();
  const name = `${when}${act}` as SceneName;
  const spot = ART.spots[(`${when}${act}` in ART.spots ? `${when}${act}` : `today${act}`) as keyof typeof ART.spots];
  return (
    <svg ref={ref} className={`world-scene ${className}`} data-testid="world-scene" data-act={act} viewBox="0 0 390 300" preserveAspectRatio="xMidYMax slice" role="img" aria-label={label}>
      <g dangerouslySetInnerHTML={html(ART.defs)} />
      <g dangerouslySetInnerHTML={html(ART.scene[name])} />
      {who && <Person who={who} x={spot.x} y={spot.y} s={spot.s} flip={spot.flip} />}
      {lamp && <g data-testid="world-lamp" data-lit={lamp === 'lit'} transform={`translate(${ART.lamps[act].x},${ART.lamps[act].y}) scale(${ART.lamps[act].s})`} dangerouslySetInnerHTML={html(lamp === 'lit' ? ART.lamp : ART.lampDark)} />}
    </svg>
  );
}

/** A small lantern, lit or not (lights: a topic's test passed alone). */
export function Lantern({ lit, size = 22 }: { lit: boolean; size?: number }) {
  return (
    <svg className={`lantern${lit ? ' is-lit' : ''}`} width={size} height={size} viewBox="-12 -18 24 30" aria-hidden="true">
      {lit && <circle cx="0" cy="-5" r="11" fill="#FFD98A" opacity=".45" />}
      <rect x="-.8" y="-2" width="1.6" height="12" fill="#6B4A2E" />
      <rect x="-5" y="-11" width="10" height="10" rx="1.6" fill={lit ? '#FFE2A0' : '#D8D2C4'} stroke="#3C4A44" strokeWidth="1.5" />
      <path d="M-6 -11 L0 -16 L6 -11Z" fill="#3C4A44" />
    </svg>
  );
}

/** A letter (an idea of a topic taken in one of his own games). */
export function LetterMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="letter-mark" width={size} height={size} viewBox="-11 -9 22 18" aria-hidden="true">
      <g transform="rotate(-8)">
        <rect x="-8" y="-6" width="16" height="12" rx="1.8" fill="#fff" stroke="#D2483A" strokeWidth="1.4" />
        <path d="M-8 -6 L0 1 L8 -6" fill="none" stroke="#D2483A" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

/** The ferry and the bridge, for the day's choice. */
export function Crossing({ kind }: { kind: 'ferry' | 'bridge' }) {
  const ref = useStill<SVGSVGElement>();
  return (
    <svg ref={ref} className="crossing-art" viewBox="0 0 164 86" aria-hidden="true">
      <g dangerouslySetInnerHTML={html(ART.defs)} />
      <g dangerouslySetInnerHTML={html(kind === 'ferry' ? ART.ferry : ART.bridge)} />
    </svg>
  );
}

const MAP_H = 1000;
const ACT_Y: Record<Act, number> = { 1: 980, 2: 640, 3: 400 };

/** The whole season as one river, bottom to top; each stop with its lights and letters. */
export function RiverMap({ world }: { world: WorldState }) {
  const ref = useStill<SVGSVGElement>();
  const here = world.stops[world.here]!;
  const p = ART.mapStops[world.here]!;
  return (
    <svg ref={ref} className="river-map" data-testid="river-map" viewBox={`0 0 390 ${MAP_H}`} role="img"
      aria-label={`The river: stop ${world.here + 1} of ${world.stops.length}, ${here.place}. ${world.lights} light${world.lights === 1 ? '' : 's'}, ${world.letters} letter${world.letters === 1 ? '' : 's'}.`}>
      <g dangerouslySetInnerHTML={html(ART.defs)} />
      <g dangerouslySetInnerHTML={html(ART.map)} />
      {([1, 2, 3] as Act[]).map((a) => {
        const text = `Act ${'I'.repeat(a)} · ${ACTS[a].name}`;
        // Uppercase, bold and spaced: about 8.4 px a letter at this size.
        const w = text.length * 8.4 + 18;
        const x0 = a === 2 ? 374 - w : 16;
        return (
          <g key={a} className={`map-act-tag is-act${a}`}>
            <rect x={x0} y={ACT_Y[a] - 13} width={w} height="19" rx="9.5" />
            <text className={`map-act is-act${a}`} x={x0 + 9} y={ACT_Y[a]}>{text}</text>
          </g>
        );
      })}
      {world.stops.map((s, i) => <MapStop key={i} stop={s} at={ART.mapStops[i]!} state={i < world.road ? 'walked' : i === world.here ? 'here' : i === world.here + 1 ? 'next' : 'fog'} />)}
      <Pawn costume={ACTS[world.act].costume} x={p.x} y={p.y - 17} s={0.42} flip={p.x >= 195} />
    </svg>
  );
}

function MapStop({ stop, at, state }: { stop: StopState; at: { x: number; y: number }; state: 'walked' | 'here' | 'next' | 'fog' }) {
  const { x, y } = at;
  const side = x < 195 ? 1 : -1;
  const known = state !== 'fog';
  const night = stop.act === 3;
  const label = stop.place;
  // The label and the stop's lanterns share one tag beside the stop, on the side away from the river's bend.
  const textW = label.length * 7.1;
  const lampW = stop.topics.length * 12;
  const tw = textW + 18 + lampW;
  const lx = x + side * 26;
  const rx0 = side > 0 ? lx - 7 : lx - tw + 7;
  const lamp0 = side > 0 ? lx + textW + 12 : lx - textW - 12 - lampW + 6;
  return (
    <g className={`map-stop is-${state}`} data-testid={`map-stop-${stop.index + 1}`} data-state={state}>
      {state === 'here' && (
        <circle cx={x} cy={y} r="22" fill="none" stroke="#D2483A" strokeWidth="2.5" opacity=".6">
          <animate attributeName="r" values="20;28;20" dur="2.4s" repeatCount="indefinite" />
          <animate attributeName="opacity" values=".7;0;.7" dur="2.4s" repeatCount="indefinite" />
        </circle>
      )}
      {state === 'walked' && <><circle cx={x} cy={y} r="17" fill="#2F5D4A" /><circle cx={x} cy={y - 2} r="17" fill="#3E7560" /></>}
      {state === 'here' && <><circle cx={x} cy={y} r="17" fill="#BFAE8F" /><circle cx={x} cy={y - 2} r="17" fill="#FFFDF7" stroke="#D2483A" strokeWidth="2.5" /></>}
      {state === 'next' && <><circle cx={x} cy={y} r="15" fill="#BFAE8F" /><circle cx={x} cy={y - 2} r="15" fill="#D9CBB0" /></>}
      {state === 'fog' && <circle cx={x} cy={y - 2} r="13" fill={night ? '#3A4176' : '#EDE4D0'} stroke={night ? '#5D6499' : '#D6C7A8'} strokeWidth="1.5" strokeDasharray="3 3" />}
      <text className="map-no" x={x} y={y + 3} textAnchor="middle" fill={state === 'walked' ? '#fff' : state === 'here' ? '#D2483A' : state === 'next' ? '#5B6A63' : night ? '#8A90C0' : '#B8A98A'}>{stop.index + 1}</text>
      <rect x={rx0} y={y - 10} width={tw} height="21" rx="10.5" fill="#FFFDF7" opacity={known ? 0.95 : night ? 0.25 : 0.6} />
      <text className="map-label" x={lx} y={y + 5} textAnchor={side > 0 ? 'start' : 'end'} fill={known ? '#2B3A35' : night ? '#C9CCEA' : '#9A8C70'}>{label}</text>
      {stop.topics.map((t, k) => {
        // As the light count has it: a refresh test failed puts the lantern out (src/world/season.ts).
        const lit = isLit(t, Date.now());
        const lxk = lamp0 + k * 12;
        return (
          <g key={t.concept.id} transform={`translate(${lxk},${y + 3}) scale(.85)`} opacity={known || lit ? 1 : 0.55}>
            {lit && <circle cx="0" cy="-5" r="9" fill="#FFD98A" opacity=".45" />}
            <rect x="-.7" y="-2" width="1.4" height="9" fill="#6B4A2E" />
            <rect x="-3.6" y="-9" width="7.2" height="7.5" rx="1.3" fill={lit ? '#FFE2A0' : '#D8D2C4'} stroke="#3C4A44" strokeWidth="1.2" />
            <path d="M-4.5 -9 L0 -12.5 L4.5 -9Z" fill="#3C4A44" />
          </g>
        );
      })}
      {stop.letters.length > 0 && (
        <g transform={`translate(${x + side * 12},${y - 20}) rotate(-8)`}>
          <rect x="-7" y="-5" width="14" height="10" rx="1.5" fill="#fff" stroke="#D2483A" strokeWidth="1.2" />
          <path d="M-7 -5 L0 1 L7 -5" fill="none" stroke="#D2483A" strokeWidth="1.2" />
          {stop.letters.length > 1 && <text className="map-count" x="9" y="-3">{stop.letters.length}</text>}
        </g>
      )}
    </g>
  );
}

export type Promotion = 'N' | 'B' | 'R' | 'Q';

/** The kitchen table at the end of the season: the pawn, now the piece chosen, passes its cap on. */
export function Homecoming({ piece }: { piece: Promotion }) {
  const ref = useStill<SVGSVGElement>();
  return (
    <svg ref={ref} className="homecoming" data-testid="homecoming" viewBox="0 0 760 330" role="img" aria-label="Home at the kitchen table">
      <g dangerouslySetInnerHTML={html(ART.defs)} />
      <g dangerouslySetInnerHTML={html(ART.homecoming)} />
      <g transform="translate(230,262) scale(1.25)" dangerouslySetInnerHTML={html(ART.promoted[piece])} />
    </svg>
  );
}

/** One piece, chosen at the end of the season. */
export function Promoted({ piece, size = 64 }: { piece: Promotion; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-34 -96 68 104" aria-hidden="true">
      <g dangerouslySetInnerHTML={html(ART.promoted[piece])} />
    </svg>
  );
}
