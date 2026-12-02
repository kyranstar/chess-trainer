import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { modernLesson, READINGS } from './notation';

const texts = (l: (typeof LESSONS)[number]) => l.steps.flatMap((s) => [...('paragraphs' in s ? s.paragraphs : []), ...('before' in s ? (s.before ?? []) : []), ...('after' in s ? s.after : [])]);

describe('lessons in modern notation (owner, 2026-11-20)', () => {
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s: no move is left in the old notation', (_id, lesson) => {
    const { unresolved } = modernLesson(lesson);
    expect(unresolved).toEqual([]);
  });

  it('Lasker: pieces and pawn moves', () => {
    const l = modernLesson(LESSONS.find((x) => x.id === 'lasker-opening-development')!).lesson;
    const t = texts(l).join(' ');
    expect(t).toContain('After (1) e4, e5 the only Pawn');
    expect(t).toContain('(2) Bc4, Bc5; (3) Nf3, Nc6; (4) d3, Nf6; (5) Nc3, d6; (6) O-O, O-O; (7) Bg5.');
    expect(t).toContain('(2) ...., exd4; (3) Qxd4');
  });

  it('Lasker: a pawn capture names its file, and checks are marked as today', () => {
    const t = texts(modernLesson(LESSONS.find((x) => x.id === 'lasker-checkmate')!).lesson).join(' ');
    expect(t).toContain('(1) e4, e5; (2) f4, Bc5; (3) fxe5??');
    expect(t).toContain('Qh4+');
  });

  it('Capablanca: descriptive notation read through the game', () => {
    const t = texts(modernLesson(LESSONS.find((x) => x.id === 'capablanca-opening-strategy')!).lesson).join(' ');
    expect(t).toContain('1 e4  or 1 d4');
    expect(t).toMatch(/1\. e4\s+e5 2\. Nf3/);
    expect(t).toContain('4. Bb5');
  });

  it('Chess Strategy (1915): descriptive notation written without spaces', () => {
    const shown = (id: string) => texts(modernLesson(LESSONS.find((x) => x.id === id)!).lesson).join(' ');
    const caro = shown('lasker-caro-kann');
    expect(caro).toMatch(/3\. e5\s+Bf5 4\. Bd3\s+Bxd3/);
    // A move named in a sentence is the side's whose move the sentence says it is.
    expect(caro).toContain('by playing dxe4 himself');
    expect(caro).toContain('Not Bg6,');
    expect(caro).toContain('because White could play e6!');
    expect(caro).toContain('attack White’s centre with f6, since the Pawn at e6');
    expect(caro).toMatch(/6\. Ne2 or Nh3/);
    // A capital X for a capture, and the book's "ch".
    const rook = shown('lasker-rook-endings');
    expect(rook).toContain('1. ... Rc7; 2. Rg2, Rd7+; 3. cxd7, and Black is stalemate.');
    expect(rook).toContain('1. Rc2, Rd7; 2. Ra2, Ra7.');
    expect(rook).toContain('the pawn reaches b7, supported by the King at a7');
    // "double ch" is shown as the 1918 book's own "double check" is.
    expect(shown('lasker-defender-forced-away')).toContain('3. Nf7+, Kg8; 4. Nh6+ double check, Kh8; 5 Qg8+, Rxg8; 6. Nf7 mate.');
    // Black's reply that the book numbers "1." is not read as a move of White's.
    expect(shown('lasker-defender-removed')).toContain('1. g5; 2. Bd6, Kc6; 3. Ne8, Bf7; and wins one of the pieces.');
    // The word "Castles", a capture marked "ch" straight after the piece, and Black's pawn move in a row.
    const giuoco = shown('lasker-giuoco-piano');
    expect(giuoco).toContain('6. Bg5, Be6 or O-O');
    expect(giuoco).toMatch(/7\. \.\.\.\s+Bxd2\+ 8\. Nbxd2\s+d5!/);
    expect(giuoco).toMatch(/9\. exd5\s+Nxd5/);
  });

  it('Lasker (1918): a move written with the square it starts from', () => {
    const t = texts(modernLesson(LESSONS.find((x) => x.id === 'lasker-pawn-weaknesses')!).lesson).join(' ');
    expect(t).toContain('(1) Nxd6, cxd6; (2) Rad1, Qf6; (3) c4, Rfe8;');
    expect(t).toContain('(8) Red2, Re5; (9) Bh6 !');
  });

  it('the moves a first version got wrong (review of ADR-064) are right', () => {
    const shown = (id: string) => texts(modernLesson(LESSONS.find((x) => x.id === id)!).lesson).join(' ');
    const strategy = shown('capablanca-opening-strategy');
    expect(strategy).toMatch(/6\. d3\s+d6/);
    expect(strategy).toContain('7. Bg5');
    expect(strategy).toContain('win quickly by Nd5');
    const centre = shown('capablanca-control-of-centre');
    expect(centre).toContain('If Nf6;');
    expect(centre).toContain('Qb3 wins a Pawn.');
    expect(centre).toContain('h3 and a3');
    expect(shown('lasker-double-attack')).not.toMatch(/Bb5\+/);
    expect(shown('lasker-mate-in-two')).not.toMatch(/Rh5\+/);
    expect(shown('lasker-mating-positions')).toMatch(/Nf7#|Nf7 mate/);
    const queen = shown('lasker-queen-mate');
    // "White checkmates by (7) Q-a7 or (7) Q-b5": Black's reply is not written, so the moves are
    // written from their text, without a sign the book does not give (never a false "+").
    expect(queen).toContain('checkmates by (7) Qa7 or (7) Qb5');
    expect(shown('lasker-opening-threats')).toContain('dxc6');
  });

  it.each(LESSONS.map((l) => [l.id, l] as const))('%s: nothing of the old notation is left in the text', (_id, lesson) => {
    // The rules lesson names the letters themselves ("Kt or N for Knight"): that is the book explaining the symbol, not a move left unconverted (ADR-067).
    const t = texts(modernLesson(lesson).lesson).join(' ').replace('Kt or N for Knight', 'N for Knight');
    expect(t).not.toMatch(/\bKt\b|\bP[a-h][1-8]x|\bO - O\b| ch\b|\b[KQRB]-[a-h][1-8]|\bP-[a-h][1-8]/);
    expect(t).not.toMatch(/[+#]\s+mate\b/);
    // A descriptive square named in a sentence ("played to B 4").
    expect(t).not.toMatch(/\b(?:to|on|at|from|of) (?:[KQ] ?)?(?:Kt|B|R|K|Q) ?[1-8]\b/);
    // Descriptive notation written without spaces (the 1915 translation): "P-K4", "KtxP", "QKtxB", "R X B", "Castles" in a move list.
    expect(t).not.toMatch(/\b[KQ]?(?:Kt|[KQRBP]) ?[-xX] ?[KQ]?(?:Kt|[KQRBP])(?![a-z])/);
    expect(t).not.toMatch(/\d\. (?:\.\.\. *)?Castles\b|\bor [KQ]?(?:Kt|[KQRB])[1-8]\b/);
  });

  it.each(READINGS.map((r) => [r.shown, r] as const))('a reading made by hand is legal in its position: %s', (_shown, r) => {
    const pos = Chess.fromSetup(parseFen(r.fen).unwrap()).unwrap();
    const move = parseUci(r.uci)!;
    expect(pos.isLegal(move)).toBe(true);
    const san = makeSan(pos, move);
    // What is shown is the move as today's notation writes it in that position (a square for a square named in prose).
    expect(r.shown.endsWith(san) || r.shown.endsWith(r.uci.slice(2, 4))).toBe(true);
    const lesson = LESSONS.find((l) => l.id === r.lesson)!;
    expect(texts(lesson).join(' ')).toContain(r.printed);
    expect(texts(modernLesson(lesson).lesson).join(' ')).toContain(r.shown);
  });

  it('the lesson as stored is not changed', () => {
    const l = LESSONS.find((x) => x.id === 'lasker-checkmate')!;
    const before = JSON.stringify(l);
    modernLesson(l);
    expect(JSON.stringify(l)).toBe(before);
  });

  it('the converted text is the reviewed snapshot (docs/audits/notation-snapshot.md)', () => {
    const lines = ['# Lessons in modern notation: every converted passage', '', 'Generated by `src/learn/notation.test.ts` (`WRITE_SNAPSHOT=1 npx vitest run src/learn/notation.test.ts`). Each passage as printed, then as shown. A change to the converter changes this file; read the difference before committing it.', ''];
    for (const l of LESSONS) {
      const shown = modernLesson(l).lesson;
      lines.push(`## ${l.id}`, '');
      const a = texts(l);
      const b = texts(shown);
      a.forEach((p, i) => {
        if (p !== b[i]) lines.push(`- printed: ${p.replace(/\s+/g, ' ')}`, `  shown:   ${b[i]!.replace(/\s+/g, ' ')}`, '');
      });
    }
    const md = `${lines.join('\n')}\n`;
    const path = 'docs/audits/notation-snapshot.md';
    if (process.env.WRITE_SNAPSHOT) writeFileSync(path, md);
    expect(readFileSync(path, 'utf8')).toBe(md);
  });
});
