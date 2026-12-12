import { describe, expect, it } from 'vitest';
import { applyUci, fenOf, positionFromFen } from '../chess/rules';
import { attackedTargets, isForkMove } from '../games/motifs';
import { keepingMoves, probeKpk } from '../endgames/kpk';
import { CONCEPT_BY_ID, LESSON_PUZZLES, LESSONS, topicLesson } from '.';

const guidedOf = (l: (typeof LESSONS)[number]) => [...(l.guided ?? []), ...(l.guidedAgain ?? [])];

describe('the topic loop content (ADR-083), held against the rules library', () => {
  it('every guided fork forks, and its rings are what the fork attacks', () => {
    for (const l of LESSONS) {
      for (const s of guidedOf(l)) {
        if (s.pattern !== 'fork') continue;
        expect(isForkMove(s.fen, s.accept[0]!), `${l.id} ${s.puzzle}`).toBe(true);
        // The answer does not take the piece that forks (the lesson stops after it).
        if (s.reply) expect(s.reply.slice(2, 4), `${l.id} ${s.puzzle}`).not.toBe(s.accept[0]!.slice(2, 4));
        if (s.rings) expect(s.rings.slice().sort()).toEqual(attackedTargets(fenOf(applyUci(positionFromFen(s.fen), s.accept[0]!)), s.accept[0]!.slice(2, 4)));
      }
    }
  });
  it('positions 1 and 2 of each set are ringed, position 3 is not', () => {
    for (const l of LESSONS.filter((x) => x.guided)) {
      for (const set of [l.guided!, l.guidedAgain ?? []]) {
        if (!set.length) continue;
        expect(set.map((s) => !!s.rings)).toEqual([true, true, false]);
      }
    }
  });
  it('every arrow on a diagram goes from a piece to what it attacks', () => {
    for (const l of LESSONS) for (const s of l.steps) {
      if (s.type === 'text' || !s.arrows) continue;
      for (const [from, to] of s.arrows) expect(attackedTargets(s.fen, from), `${l.id} ${from}${to}`).toContain(to);
    }
  });
  it('every position of a lesson can be read', () => {
    for (const l of LESSONS) {
      for (const s of l.steps) if (s.type !== 'text') expect(() => positionFromFen(s.fen), l.id).not.toThrow();
      for (const s of guidedOf(l)) expect(() => positionFromFen(s.fen), l.id).not.toThrow();
    }
  });
  it('the positions a lesson is built on are never asked again as new, and the two sets share none', () => {
    const fork = topicLesson(CONCEPT_BY_ID.get('tactics.double-attack')!)!;
    expect(fork.id).toBe('wikipedia-fork');
    const first = fork.guided!.map((s) => s.puzzle);
    const again = fork.guidedAgain!.map((s) => s.puzzle);
    for (const id of [...first, ...again, 'WiaJA']) expect(LESSON_PUZZLES.has(id!)).toBe(true);
    expect(new Set([...first, ...again]).size).toBe(6);
  });
  it('an open text names its licence and its revision', () => {
    for (const l of LESSONS.filter((x) => x.licence)) {
      expect(l.attribution?.revision).toBeGreaterThan(0);
      expect(l.attribution?.url).toContain(String(l.attribution?.revision));
    }
  });
});

describe('the opposition and Italian Game lessons (ADR-085), held against the table and the rules', () => {
  const square = (fen: string, piece: 'K' | 'k') => {
    const rows = fen.split(' ')[0]!.split('/');
    for (const [r, row] of rows.entries()) {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else { if (ch === piece) return { file: f, rank: 7 - r }; f++; }
      }
    }
    throw new Error(`no ${piece} in ${fen}`);
  };
  const name = (s: { file: number; rank: number }) => `${'abcdefgh'[s.file]}${s.rank + 1}`;

  it('opens each topic before the 1918 chapter, which stays under "Read more"', () => {
    expect(topicLesson(CONCEPT_BY_ID.get('endgame.opposition')!)!.id).toBe('wikipedia-opposition');
    expect(topicLesson(CONCEPT_BY_ID.get('opening.italian')!)!.id).toBe('wikipedia-italian-game');
    expect(CONCEPT_BY_ID.get('endgame.opposition')!.localLessons).toContain('lasker-opposition');
    expect(CONCEPT_BY_ID.get('opening.italian')!.localLessons).toContain('lasker-giuoco-piano');
  });
  it('the diagram is what its caption says: Black to move loses, White to move draws', () => {
    const l = topicLesson(CONCEPT_BY_ID.get('endgame.opposition')!)!;
    const first = l.steps[0]!;
    const fen = first.type === 'board' ? first.fen : '';
    expect(probeKpk(fen)).toBe('win');
    expect(probeKpk(fen.replace(' b ', ' w '))).toBe('draw');
  });
  it('each guided move is the only winning move and takes the direct opposition; the reply keeps the win', () => {
    const l = topicLesson(CONCEPT_BY_ID.get('endgame.opposition')!)!;
    for (const s of guidedOf(l)) {
      const accept = s.accept as string[];
      expect(keepingMoves(s.fen), s.fen).toEqual(accept);
      const after = fenOf(applyUci(positionFromFen(s.fen), accept[0]!));
      const w = square(after, 'K');
      const b = square(after, 'k');
      const direct = (w.file === b.file && Math.abs(w.rank - b.rank) === 2) || (w.rank === b.rank && Math.abs(w.file - b.file) === 2);
      expect(direct, s.fen).toBe(true);
      if (s.rings) expect(s.rings).toEqual([name(square(s.fen, 'k'))]);
      expect(probeKpk(fenOf(applyUci(positionFromFen(after), s.reply!)))).toBe('win');
    }
  });
  it('the Italian is played move by move, each position following from the one before', () => {
    const l = topicLesson(CONCEPT_BY_ID.get('opening.italian')!)!;
    let pos = positionFromFen(l.guided![0]!.fen);
    for (const s of l.guided!) {
      expect(fenOf(pos), s.task).toBe(s.fen);
      pos = applyUci(applyUci(pos, (s.accept as string[])[0]!), s.reply!);
    }
    const first = l.steps[0]!;
    const shown = first.type === 'board' ? first.fen : '';
    expect(fenOf(applyUci(positionFromFen(l.guided![2]!.fen), 'f1c4'))).toBe(shown);
  });
});
