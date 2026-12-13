/**
 * Sounds (ADR-101): a soft click for a move, a lower knock for a capture, two rising notes for a
 * right answer and one low note for a wrong one. Made on the device with Web Audio (no files),
 * in the "ambient" audio session where the browser has one, so the phone's silent switch
 * silences them and music from another app keeps playing. On unless switched off on this device.
 */
export type SoundKind = 'move' | 'capture' | 'right' | 'wrong';

export const SOUND_KEY = 'ct.sounds';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const store = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function soundOn(s: Store | null = store()): boolean {
  try {
    return s?.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean, s: Store | null = store()): void {
  try {
    if (on) s?.removeItem(SOUND_KEY);
    else s?.setItem(SOUND_KEY, 'off');
  } catch {
    // A browser that keeps nothing plays sounds.
  }
}

/** The notes of each sound: frequency in Hz, start and length in seconds, loudness, wave. */
export interface Note { hz: number; at: number; len: number; gain: number; wave: OscillatorType }
export const NOTES: Record<SoundKind, Note[]> = {
  move: [{ hz: 520, at: 0, len: 0.05, gain: 0.12, wave: 'triangle' }],
  capture: [{ hz: 300, at: 0, len: 0.08, gain: 0.18, wave: 'triangle' }, { hz: 180, at: 0.01, len: 0.07, gain: 0.1, wave: 'sine' }],
  right: [{ hz: 660, at: 0, len: 0.09, gain: 0.1, wave: 'sine' }, { hz: 990, at: 0.08, len: 0.14, gain: 0.1, wave: 'sine' }],
  wrong: [{ hz: 196, at: 0, len: 0.18, gain: 0.1, wave: 'sine' }],
};

type AudioCtor = new () => AudioContext;
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const w = typeof window === 'undefined' ? null : (window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor });
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  if (!Ctor) return null;
  try {
    // Sounds that mix with other audio and obey the silent switch (Apple's "ambient" category).
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
  } catch {
    // Older browsers have no audio session.
  }
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  return ctx;
}

export function playSound(kind: SoundKind): void {
  if (!soundOn()) return;
  const ac = context();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') void ac.resume();
    const t0 = ac.currentTime + 0.01;
    for (const n of NOTES[kind]) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = n.wave;
      osc.frequency.value = n.hz;
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(n.gain, t0 + n.at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
      osc.connect(g).connect(ac.destination);
      osc.start(t0 + n.at);
      osc.stop(t0 + n.at + n.len + 0.02);
    }
  } catch {
    // A sound that cannot play is no fault.
  }
}

/** Whether a move took a piece: fewer pieces after it than before. */
export function tookPiece(fenBefore: string, fenAfter: string): boolean {
  const count = (fen: string) => (fen.split(' ')[0]!.match(/[pnbrqk]/gi) ?? []).length;
  return count(fenAfter) < count(fenBefore);
}
