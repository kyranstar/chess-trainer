import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { parseUci } from 'chessops/util';
import { modernLesson, READINGS } from './notation';

/** The two books that write their moves in words (the converter's `WORDS`): read by hand, never placed by rule. */
const WORDS_SOURCES = ['blue-book-of-chess-1910', 'hoyles-games-modernized-1909'];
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

  it('The Blue Book (1910) and Hoyle (1909): moves written in words, every one read by hand', () => {
    const shown = (id: string) => texts(modernLesson(LESSONS.find((x) => x.id === id)!).lesson).join(' ');
    // A square in a sentence becomes the square; the book's words round it stay.
    const check = shown('bluebook-discovered-check');
    expect(check).toContain('By the simple move of the White Rook to g5, checking the Black King');
    expect(check).toContain('White first move is, Queen to d5 checking. Black is obliged to retreat his King to h8, because, were he to play him to f8, the Q would checkmate at once.');
    expect(check).toContain('White gives check with his Knight at f7; this brings the King back again to g8,');
    expect(check).toContain('by moving the Knight to h6, checking with both Q. and Knight;');
    expect(check).toContain('as before, the King must go to h8; and now follows a beautiful move--');
    expect(check).toContain('White plays his Queen down to g8 (next square to the Black King)');
    expect(check).toContain('the Knight then gives the _smothered mate_ at f7.');
    // A row of the game: the book numbers Black's move with White's number. Black's squares are counted from Black's side.
    const queen = shown('bluebook-queen-shut-in');
    expect(queen).toMatch(/10\. b3\s+10\. Qxa1/);
    expect(queen).toContain("which you feared to withdraw to b3, on account of the adverse Knight's giving check at d3,");
    expect(queen).toMatch(/12\. Nxc4\s+12\. O-O 13\. Qd2\s+13\. c5/);
    expect(queen).toContain('to bring the Queen off, by playing her to d4, giving check.');
    expect(queen).toMatch(/15\. Qg5\s+15\. Ne8/);
    expect(queen).toContain('you might have played the Knight to a5, in which case, by afterwards moving the Rook to a1, it would have been impossible for his Queen to get away.');
    expect(queen).toMatch(/16\. Qe3\s+16\. h6/);
    expect(queen).toMatch(/17\. h3\s+17\. Kh8/);
    const before = shown('bluebook-move-before-taking');
    expect(before).toMatch(/4\. d4\s+4\. exd4/);
    expect(before).toContain('was good enough, (4. d4), but when he took your Pawn with his, instead of taking again,');
    expect(before).toMatch(/5\. Bxf7\+\s+5\. Kxf7 6\. Qh5\+\s+6\. Kf8 7\. Qxc5\+/);
    expect(before).toContain('by the check of the adverse Queen at h5.');
    // Hoyle: "takes", "to", "sq." and ": ch."; a row that begins with White's dots.
    const defence = shown('hoyle-defence');
    expect(defence).toMatch(/21\. Qe2\s+\.\.\./);
    expect(defence).toContain('because Black threatens 21. ... Bxh3, discovering an attack upon the Queen with his Rook.');
    expect(defence).toMatch(/\.\.\.\s+28\. gxf5 29\. Nxf5\s+29\. Ng8/);
    expect(defence).toContain('And wins, as the mate with Qg7 cannot be prevented.)');
    expect(defence).toContain('but to play 28. ... Ng8.');
    expect(defence).toMatch(/29\. Nxf5\s+29\. Ne8 \(!\)/);
    expect(defence).toContain('to defend the R P with 29.... Ng8, White would win with 30. Qg3 and mate to follow at g7 with the Queen.)');
    // The row is quoted to White's check: Black's 31st move and the sentence after it are left out (see the spec).
    expect(defence).toMatch(/30\. Qxh6\+\s+30\. Kg8 31\. Qg5\+ And the game is drawn by White giving "Perpetual check\."$/);
    // Nothing of these two books is placed by rule: every changed word is one of the readings.
    for (const l of LESSONS.filter((x) => WORDS_SOURCES.includes(x.sourceId))) {
      expect(modernLesson(l).placed, l.id).toEqual([]);
      const mine = READINGS.filter((r) => r.lesson === l.id);
      expect(mine.length, l.id).toBeGreaterThan(0);
      // Each reading's printed words stand in the lesson, and no reading's words lie inside another's
      // (the readings are applied one after another, so one must not eat part of the next).
      for (const r of mine) for (const o of mine) if (r !== o) expect(o.printed.includes(r.printed), `${r.printed} | ${o.printed}`).toBe(false);
    }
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
    if (WORDS_SOURCES.includes(lesson.sourceId)) {
      // Moves and squares written in words (the Blue Book, Hoyle). A square named from a piece: "K. Kt's 5th", "Rook's sq.", "Queen's 3d square".
      expect(t).not.toMatch(/\b(?:Kt|[KQRB]|King|Queen|Rook|Bishop|Knight)\.?'s (?:\d(?:st|d|nd|rd|th)\b|sq\b|square\b)/);
      // "her 5th sq.", "Queen to her 2d", "K. to his R's sq.".
      expect(t).not.toMatch(/\b(?:her|his|your) (?:\d(?:st|d|nd|rd|th)\b|sq\b)|\bsq\./);
      // "Kt to K sq.", "Q to Kt 3", "at Kt 7"; "B takes P", "Kt. takes Kt."; "(ch.)", "(check)", ": ch.".
      expect(t).not.toMatch(/\b(?:to|at) (?:[KQ] )?(?:Kt|[KQRB]) (?:[1-8]|sq)\b/);
      expect(t).not.toMatch(/\b(?:Kt|[KQRBP]|King|Queen|Rook|Bishop|Knight|Pawn)\.? takes\b|\((?:ch\.|check)\)|: ch\b/);
    }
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
