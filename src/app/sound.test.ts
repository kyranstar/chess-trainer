import { describe, expect, it } from 'vitest';
import { NOTES, setSoundOn, soundOn, SOUND_KEY, tookPiece } from './sound';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('sounds', () => {
  it('are on until switched off, and back on', () => {
    const s = mem();
    expect(soundOn(s)).toBe(true);
    setSoundOn(false, s);
    expect(s.m.get(SOUND_KEY)).toBe('off');
    expect(soundOn(s)).toBe(false);
    setSoundOn(true, s);
    expect(soundOn(s)).toBe(true);
  });
  it('a capture is told by a piece fewer', () => {
    expect(tookPiece('rnbqkbnr/pppp1ppp/8/4p3/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2', 'rnbqkbnr/pppp1ppp/8/4P3/8/8/PPP1PPPP/RNBQKBNR b KQkq - 0 2')).toBe(true);
    expect(tookPiece('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe(false);
  });
  it('every sound is short and quiet', () => {
    for (const notes of Object.values(NOTES)) for (const n of notes) {
      expect(n.at + n.len).toBeLessThanOrEqual(0.25);
      expect(n.gain).toBeLessThanOrEqual(0.2);
    }
  });
});
