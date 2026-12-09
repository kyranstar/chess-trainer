import { describe, expect, it } from 'vitest';
import { applyUci, fenOf, positionFromFen } from '../chess/rules';
import { attackedTargets, isForkMove } from '../games/motifs';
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
