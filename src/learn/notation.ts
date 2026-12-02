/**
 * Lessons in modern notation (owner, 2026-11-20: "translate all of the old notation into modern
 * notation"). The lesson files stay as the books print them (their text is checked against the
 * books); what is shown is converted here.
 *
 * Two old styles: Lasker (1918) names squares as today but writes the piece and a dash ("Kt-f3",
 * "P-e4", "Pxe5"); Capablanca (1921) uses descriptive notation ("Kt - K B 3", "P x P"), and so does
 * the English translation of Lasker's Chess Strategy (1915: "Kt-KB3", "PxP", "R X B").
 *
 * A third style is not read mechanically at all: The Blue Book of Chess (1910) and Hoyle's Games
 * Modernized (1909) write their moves in words ("Queen to her 5th square", "Kt takes P: ch.",
 * "K. Kt's 8th"), in sentences as often as in rows. Every such move and square is read once by
 * hand (`READINGS`) and checked by a test against the position it is played in; nothing of
 * these two books is placed by the rules below.
 *
 * The rule that keeps it honest (ADR-064: a first version placed moves wherever they happened to
 * fit and wrote wrong chess): a move is placed only in the position the text is narrating — the
 * numbered move of the game being told (numbers count from each diagram's own move number), or
 * the next move after the last one placed with nothing but punctuation between — and only if
 * exactly one legal move there fits it, its check agreeing with the book's. Placed, it is written
 * as today's notation with its check or mate. Not placed, a Lasker piece move or pawn advance is
 * rewritten from its text alone (the square is already in today's form); anything else is left as
 * printed and reported.
 */
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Move, NormalMove, Role } from 'chessops/types';
import { parseSquare, squareFile, squareRank } from 'chessops/util';
import type { Lesson, LessonStep } from '../content/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ROLE: Record<string, Role> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', Kt: 'knight', P: 'pawn' };
const DESC_FILES: Record<string, number[]> = { QR: [0], QKt: [1], QB: [2], Q: [3], K: [4], KB: [5], KKt: [6], KR: [7], R: [0, 7], Kt: [1, 6], B: [2, 5] };

type Spec =
  | { kind: 'castle'; long?: boolean }
  | { kind: 'move'; role: Role; capture: boolean; from?: number; to?: number; files?: number[]; rank?: number; captured?: Role; capturedFiles?: number[] };

interface Found {
  start: number;
  end: number;
  spec: Spec;
  /** The book's check mark: '' none, '+' check (or "ch"), '++' (Lasker: double check or mate). */
  check: string;
  marks: string;
  /** Lasker only: the move written today from its text alone, when no position places it. */
  plain?: string;
  /** Words of the book's check mark that are kept after the move ("double ch" is shown as "+ double check"). */
  tail?: string;
}

const LASKER = /\b(Kt|[KQRBP])([a-h][1-8])?\s?([-x])\s?([a-hA-H])([1-8])(?: ?(\+\/-|\+\+|\+|#))?([?!]*)/g;
const DESCRIPTIVE = /\b(Kt|[KQRBP]) ?([-xX]) ?(?:((?:[KQ] ?)?(?:Kt|[BR])?) ?([1-8])|((?:[KQ] ?)?(?:Kt|[BR])? ?)(Kt|[KQRBP])(?=ch\b|(?![a-z])))((?: ?(?:double )?ch)?)([?!]*)/g;
/** What may stand between two moves of one list: punctuation, asides in brackets, and the words for check and mate. */
function listGap(gap: string): boolean {
  return /^[\s,;.:]*$/.test(gap.replace(/\([^()]*\)/g, '').replace(/\b(?:double check|discovered check|check|mate|checkmate|ch)\b/gi, ''));
}

const CASTLE = /\b([oO0]) ?- ?\1( ?- ?\1)?(\+)?([?!]*)/g;
/** The 1915 translation writes the word in its move lists: "7. Castles", "Castles QR". Without a side, either. */
const CASTLES_WORD = /\bCastles(?: ([KQ])R)?\b([?!]*)/g;

function find(text: string, dialect: 'lasker' | 'descriptive' | 'words'): Found[] {
  const out: Found[] = [];
  // Moves written in words are read by hand (READINGS): what is left is already today's notation.
  if (dialect === 'words') return out;
  for (const m of text.matchAll(CASTLE)) out.push({ start: m.index!, end: m.index! + m[0].length, spec: { kind: 'castle', long: !!m[2] }, check: m[3] ?? '', marks: m[4] ?? '', plain: m[2] ? 'O-O-O' : 'O-O' });
  if (dialect === 'lasker') {
    for (const m of text.matchAll(LASKER)) {
      // "Pd7xc6": the pawn's own square is written, so its file is known without a position.
      const origin = m[2];
      const sq = `${m[4]!.toLowerCase()}${m[5]}`;
      const capture = m[3] === 'x';
      // "+/-" and "#" are this text's marks for mate; "++" its double check or mate.
      const check = m[6] === '#' || m[6] === '+/-' ? '++' : (m[6] ?? '');
      const plain = m[1] === 'P' ? (capture ? (origin ? `${origin[0]}x${sq}` : undefined) : sq) : `${m[1] === 'Kt' ? 'N' : m[1]}${origin ?? ''}${capture ? 'x' : ''}${sq}`;
      out.push({ start: m.index!, end: m.index! + m[0].length, spec: { kind: 'move', role: ROLE[m[1]!]!, capture, to: parseSquare(sq)!, ...(origin ? { from: parseSquare(origin)! } : {}) }, check, marks: m[7] ?? '', plain });
    }
  } else {
    for (const m of text.matchAll(CASTLES_WORD)) out.push({ start: m.index!, end: m.index! + m[0].length, spec: { kind: 'castle', ...(m[1] ? { long: m[1] === 'Q' } : {}) }, check: '', marks: m[2] ?? '' });
    for (const m of text.matchAll(DESCRIPTIVE)) {
      const role = ROLE[m[1]!]!;
      const capture = m[2] !== '-';
      const check = m[7]?.trim().endsWith('ch') ? '+' : '';
      const tail = m[7]?.includes('double') ? ' double check' : undefined;
      if (m[4]) {
        const files = DESC_FILES[(m[3] ?? '').replace(/\s+/g, '')];
        if (!files) continue;
        // General advice ("avoid P - K R 3") is written from White's side, as books write it.
        const plain = role === 'pawn' && !capture && files.length === 1 ? `${'abcdefgh'[files[0]!]}${m[4]}` : undefined;
        out.push({ start: m.index!, end: m.index! + m[0].length, spec: { kind: 'move', role, capture, files, rank: Number(m[4]) }, check, marks: m[8] ?? '', plain, tail });
      } else if (capture && m[6]) {
        const q = (m[5] ?? '').replace(/\s+/g, '');
        out.push({ start: m.index!, end: m.index! + m[0].length, spec: { kind: 'move', role, capture, captured: ROLE[m[6]]!, capturedFiles: q ? DESC_FILES[q] : undefined }, check, marks: m[8] ?? '', tail });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start).filter((f, i, all) => i === 0 || f.start >= all[i - 1]!.end);
}

function legalMoves(pos: Chess): NormalMove[] {
  const out: NormalMove[] = [];
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const piece = pos.board.get(from)!;
      const promo = piece.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7);
      out.push(promo ? { from, to, promotion: 'queen' } : { from, to });
    }
  }
  return out;
}

function fits(pos: Chess, m: NormalMove, spec: Spec): boolean {
  const piece = pos.board.get(m.from)!;
  const target = pos.board.get(m.to);
  const castle = piece.role === 'king' && (Math.abs(squareFile(m.to) - squareFile(m.from)) > 1 || (target?.color === piece.color && target.role === 'rook'));
  if (spec.kind === 'castle') return castle && (spec.long === undefined || (squareFile(m.to) < squareFile(m.from)) === spec.long);
  if (castle || piece.role !== spec.role) return false;
  const enPassant = piece.role === 'pawn' && squareFile(m.to) !== squareFile(m.from) && !target;
  const captured: Role | undefined = enPassant ? 'pawn' : target && target.color !== piece.color ? target.role : undefined;
  if (spec.capture !== !!captured) return false;
  // "Ra1-d1": the book names the square the piece comes from.
  if (spec.from !== undefined && m.from !== spec.from) return false;
  if (spec.to !== undefined) return m.to === spec.to;
  if (spec.captured) return captured === spec.captured && (!spec.capturedFiles || spec.capturedFiles.includes(squareFile(m.to)));
  const rank = piece.color === 'white' ? spec.rank! - 1 : 8 - spec.rank!;
  return squareRank(m.to) === rank && spec.files!.includes(squareFile(m.to));
}

/** The one legal move the written move names in this position, its check agreeing with the book's mark. */
function place(pos: Chess, f: Found): { move: NormalMove; san: string } | null {
  const all = legalMoves(pos).filter((m) => fits(pos, m, f.spec));
  if (all.length !== 1) return null;
  const move = all[0]!;
  const san = makeSan(pos, move as Move);
  if (f.check && !/[+#]$/.test(san)) return null;
  return { move, san };
}

/**
 * A move named in a sentence, not in the game ("threatening Kt x P to follow"), may be either side's;
 * in descriptive notation the square depends on the side. When both sides have a move that fits, the
 * sentence says whose it is: these are those sentences, read once (ADR-064), each checked by a test.
 */
const PROSE_SIDE: { lesson: string; phrase: string; side: 'white' | 'black' }[] = [
  { lesson: 'capablanca-opening-strategy', phrase: 'Bishop for Knight with Kt x P to follow', side: 'black' },
  { lesson: 'capablanca-opening-strategy', phrase: 'combination to win quickly by Kt - Q 5', side: 'white' },
  { lesson: 'capablanca-control-of-centre', phrase: 'To prevent Kt - Q 5', side: 'white' },
  { lesson: 'lasker-caro-kann', phrase: 'by playing PxP himself', side: 'black' },
];

/**
 * Places where the book's words cannot be rewritten mechanically, read once (ADR-064), each
 * checked by a test against its position:
 *  - "R-e8" where both Black rooks can go to e8: today's notation must say which; the f-rook, the
 *    one that goes to e8 in such positions (the a-rook keeps its file);
 *  - "played to B 4", a square named in a sentence, not a move: from f1 the Bishop's only B4 is c4;
 *  - in the 1915 translation, squares and half-written moves named in a sentence ("posted at R5",
 *    "6. Kt-K2 or KR3"): each is read in the position the sentence is about;
 *  - in the same book, a piece named by its wing ("QKtxB", "KKtxP"): the Queen's Knight is the one
 *    that came from b1 or b8, which the game's own moves show;
 *  - in The Blue Book of Chess (1910) and Hoyle's Games Modernized (1909), every move and every
 *    square: they are written in words, each side counting from its own back rank ("Queen to her
 *    5th square" is Qd5 for White; "K. B's 7th" is f7 for White). A square is shown as a square
 *    and the book's own words around it are kept ("his Queen down to g8"); a move in a row of the
 *    game is shown as today's notation writes it. "Kt." in a sentence is shown as "Knight".
 */
export const READINGS: { lesson: string; printed: string; shown: string; fen: string; uci: string }[] = [
  { lesson: 'lasker-pin', printed: 'third time with R-e8', shown: 'third time with Rfe8', fen: 'r4rk1/pppbqppp/1bn2n2/4p1B1/3P4/1BN2N1P/PPPQ1PP1/R3R1K1 b - - 0 1', uci: 'f8e8' },
  { lesson: 'capablanca-opening-strategy', printed: 'played to B 4', shown: 'played to c4', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4', uci: 'f1c4' },
  { lesson: 'lasker-rook-endings', printed: 'posted at R5', shown: 'posted at a5', fen: '8/r5pk/P6p/8/8/6P1/R5KP/8 w - - 4 3', uci: 'a2a5' },
  { lesson: 'lasker-rook-endings', printed: 'the R at R7', shown: 'the R at a7', fen: '8/3r2pk/P6p/8/8/6P1/R5KP/8 b - - 3 2', uci: 'd7a7' },
  { lesson: 'lasker-rook-endings', printed: 'reaches Kt7', shown: 'reaches b7', fen: '8/K7/1P6/5k2/4r3/8/8/8 w - - 5 5', uci: 'b6b7' },
  { lesson: 'lasker-rook-endings', printed: 'the King at R7', shown: 'the King at a7', fen: '8/8/KP6/8/4rk2/8/8/8 w - - 3 4', uci: 'a6a7' },
  { lesson: 'lasker-rook-endings', printed: 'his Rook at Q7', shown: 'his Rook at d7', fen: '2K5/3P3R/2k5/3r4/6p1/7p/8/8 b - - 0 1', uci: 'd5d7' },
  { lesson: 'lasker-rook-endings', printed: 'plays P-Kt6', shown: 'plays g3', fen: '2K5/3R4/2k5/8/6p1/7p/8/8 b - - 0 2', uci: 'g4g3' },
  { lesson: 'lasker-defender-removed', printed: 'capture on K5', shown: 'capture on e4', fen: '2r2rk1/p4ppp/1pbR1n2/2p5/4P3/1BP2N2/1P3PPP/4R1K1 b - - 0 1', uci: 'c6e4' },
  { lesson: 'lasker-defender-removed', printed: 'after which BxKt', shown: 'after which Bxf3', fen: '2r2rk1/p4ppp/1p3R2/2p5/4b3/1BP2N2/1P3PPP/4R1K1 b - - 0 2', uci: 'e4f3' },
  { lesson: 'lasker-defender-removed', printed: 'recaptures from B6', shown: 'recaptures from f6', fen: '2r2rk1/p4ppp/1p1R1n2/2p5/4b3/1BP2N2/1P3PPP/4R1K1 w - - 0 2', uci: 'd6f6' },
  { lesson: 'lasker-defender-removed', printed: 'the pawn at B7', shown: 'the pawn at c7', fen: '8/pkpn2pp/1p6/1N6/5B2/P1P2PP1/b6P/6K1 w - - 0 1', uci: 'b5c7' },
  // The book numbers Black's reply "1." (White's 1. KtxP came first): read as the line the question plays.
  { lesson: 'lasker-defender-removed', printed: '1. P-Kt4; 2. B-Q6, K-B3; 3. Kt-K8, B-B2', shown: '1. g5; 2. Bd6, Kc6; 3. Ne8, Bf7', fen: '4N3/p2n3p/1pkB4/6p1/8/P1P2PP1/b6P/6K1 b - - 3 3', uci: 'a2f7' },
  { lesson: 'lasker-defender-forced-away', printed: 'the Bishop to Kt4 or B1', shown: 'the Bishop to b5 or c8', fen: '8/6pk/bp1P3p/2p5/2n5/4N1B1/P6P/K7 b - - 0 2', uci: 'a6c8' },
  { lesson: 'lasker-defender-forced-away', printed: 'tied to her KB2', shown: 'tied to her f7', fen: '2b1qr1k/4n1pp/pN6/2R1N3/2Q5/8/P5PP/6K1 b - - 0 1', uci: 'e8f7' },
  // "BI" is the e-text's misprint for B1, Black's c8.
  { lesson: 'lasker-defender-forced-away', printed: 'the B at BI', shown: 'the B at c8', fen: '2b1qr1k/4n1pp/pN6/2R1N3/2Q5/8/P5PP/6K1 w - - 0 1', uci: 'b6c8' },
  { lesson: 'lasker-giuoco-piano', printed: 'his Queen to K2', shown: 'his Queen to e7', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R b KQkq - 0 4', uci: 'd8e7' },
  // White's eighth move and Black's reply, as the row prints them (its own spacing stands between the two):
  // the Queen's Knight is the one from b1 (the lesson's board after these moves is replayed from the start
  // with Nbxd2 by the lesson gate), and the reply is Black's P-Q4.
  { lesson: 'lasker-giuoco-piano', printed: '8. QKtxB           P-Q4', shown: '8. Nbxd2           d5', fen: 'r1bqk2r/pppp1ppp/2n2n2/8/2BPP3/5N2/PP1N1PPP/R2QK2R b KQkq - 0 8', uci: 'd7d5' },
  { lesson: 'lasker-giuoco-piano', printed: 'KKtxP', shown: 'Nxd5', fen: 'r1bqk2r/ppp2ppp/2n2n2/3P4/2BP4/5N2/PP1N1PPP/R2QK2R b KQkq - 0 9', uci: 'f6d5' },
  { lesson: 'lasker-caro-kann', printed: 'or KR3', shown: 'or Nh3', fen: 'rn1qkbnr/pp3ppp/2p1p3/3pP3/3P4/3Q4/PPP2PPP/RNB1K1NR w KQkq - 0 6', uci: 'g1h3' },
  { lesson: 'lasker-caro-kann', printed: 'the Pawn at K3', shown: 'the Pawn at e6', fen: 'rn1qkbnr/pp2pppp/2p5/3pP3/3P4/3Q4/PPP2PPP/RNB1K1NR b KQkq - 0 5', uci: 'e7e6' },
  { lesson: 'lasker-caro-kann', printed: 'to reach QB4', shown: 'to reach c5', fen: 'rn1qkbnr/pp3ppp/2p1p3/3pP3/3P4/3Q4/PPP1NPPP/RNB1K2R b KQkq - 1 6', uci: 'c6c5' },
  // The Blue Book of Chess (1910), Chapter I: Diagram No. 10 (the Rook that covers a check and gives one).
  { lesson: 'bluebook-discovered-check', printed: "the White Rook to K. Kt's 5th square", shown: 'the White Rook to g5', fen: '7Q/4qpR1/3pn3/4k3/4rp1K/8/8/8 w - - 0 1', uci: 'g7g5' },
  // Diagram No. 12 (the smothered mate), move by move as the paragraph tells it.
  { lesson: 'bluebook-discovered-check', printed: 'Queen to her 5th square', shown: 'Queen to d5', fen: 'r1r3k1/p5pp/8/6N1/8/7P/1q5P/3Q3K w - - 0 1', uci: 'd1d5' },
  { lesson: 'bluebook-discovered-check', printed: "his King to the R's sq.", shown: 'his King to h8', fen: 'r1r3k1/p5pp/8/3Q2N1/8/7P/1q5P/7K b - - 1 1', uci: 'g8h8' },
  { lesson: 'bluebook-discovered-check', printed: "play him to his B's sq.", shown: 'play him to f8', fen: 'r1r3k1/p5pp/8/3Q2N1/8/7P/1q5P/7K b - - 1 1', uci: 'g8f8' },
  { lesson: 'bluebook-discovered-check', printed: "with his Kt. at K. B's 7th", shown: 'with his Knight at f7', fen: 'r1r4k/p5pp/8/3Q2N1/8/7P/1q5P/7K w - - 2 2', uci: 'g5f7' },
  { lesson: 'bluebook-discovered-check', printed: "back again to Knight's sq.", shown: 'back again to g8', fen: 'r1r4k/p4Npp/8/3Q4/8/7P/1q5P/7K b - - 3 2', uci: 'h8g8' },
  { lesson: 'bluebook-discovered-check', printed: "the Knight to K. Rook's 6th", shown: 'the Knight to h6', fen: 'r1r3k1/p4Npp/8/3Q4/8/7P/1q5P/7K w - - 4 3', uci: 'f7h6' },
  { lesson: 'bluebook-discovered-check', printed: "the King must go to Rook's sq.", shown: 'the King must go to h8', fen: 'r1r3k1/p5pp/7N/3Q4/8/7P/1q5P/7K b - - 5 3', uci: 'g8h8' },
  { lesson: 'bluebook-discovered-check', printed: "his Queen down to K. Kt's 8th", shown: 'his Queen down to g8', fen: 'r1r4k/p5pp/7N/3Q4/8/7P/1q5P/7K w - - 6 4', uci: 'd5g8' },
  { lesson: 'bluebook-discovered-check', printed: "at K. B's 7th square", shown: 'at f7', fen: 'r5rk/p5pp/7N/8/8/7P/1q5P/7K w - - 0 5', uci: 'h6f7' },
  // The Blue Book's "Preliminary Game", moves 10 to 18: each row of the game (the book numbers Black's
  // move with the same number as White's) and each square named in a note, in the position it is played in.
  { lesson: 'bluebook-queen-shut-in', printed: "10. Pawn to Q. Kt's 3d.", shown: '10. b3', fen: 'r1b1k2r/pppp1ppp/5n2/4n3/2BqP3/5P2/PP1N2PP/R1BQK2R w KQkq - 1 10', uci: 'b2b3' },
  { lesson: 'bluebook-queen-shut-in', printed: "10. Q. takes Queen's Rook.", shown: '10. Qxa1', fen: 'r1b1k2r/pppp1ppp/5n2/4n3/2BqP3/1P3P2/P2N2PP/R1BQK2R b KQkq - 0 10', uci: 'd4a1' },
  // The Bishop's retreat White "feared", and the Knight's check that would answer it.
  { lesson: 'bluebook-queen-shut-in', printed: "to withdraw to Q. Kt's 3d sq.", shown: 'to withdraw to b3', fen: 'r1b1k2r/pppp1ppp/5n2/4n3/2BqP3/5P2/PP1N2PP/R1BQK2R w KQkq - 1 10', uci: 'c4b3' },
  { lesson: 'bluebook-queen-shut-in', printed: "giving check at your Queen's 3d square", shown: 'giving check at d3', fen: 'r1b1k2r/pppp1ppp/5n2/4n3/3qP3/1B3P2/PP1N2PP/R1BQK2R b KQkq - 2 10', uci: 'e5d3' },
  { lesson: 'bluebook-queen-shut-in', printed: '12. Kt. takes Kt.', shown: '12. Nxc4', fen: 'r1b1k2r/pppp1ppp/5n2/8/2n1P3/1P3P2/P2N2PP/q1BQ1RK1 w kq - 0 12', uci: 'd2c4' },
  { lesson: 'bluebook-queen-shut-in', printed: '12. Castles.', shown: '12. O-O', fen: 'r1b1k2r/pppp1ppp/5n2/8/2N1P3/1P3P2/P5PP/q1BQ1RK1 b kq - 0 12', uci: 'e8g8' },
  { lesson: 'bluebook-queen-shut-in', printed: '13. Queen to her 2d.', shown: '13. Qd2', fen: 'r1b2rk1/pppp1ppp/5n2/8/2N1P3/1P3P2/P5PP/q1BQ1RK1 w - - 1 13', uci: 'd1d2' },
  { lesson: 'bluebook-queen-shut-in', printed: "13. Q. B's Pawn to B's 4th.", shown: '13. c5', fen: 'r1b2rk1/pppp1ppp/5n2/8/2N1P3/1P3P2/P2Q2PP/q1B2RK1 b - - 2 13', uci: 'c7c5' },
  // What Black's pawn move prepares: "her 5th" is the black Queen's, d4 (the position after 13. ... c5, Black to move again).
  { lesson: 'bluebook-queen-shut-in', printed: 'by playing her to her 5th sq.', shown: 'by playing her to d4', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/P2Q2PP/q1B2RK1 b - - 0 14', uci: 'a1d4' },
  { lesson: 'bluebook-queen-shut-in', printed: "14. Bishop to Q. Kt's 2d.", shown: '14. Bb2', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/P2Q2PP/q1B2RK1 w - - 0 14', uci: 'c1b2' },
  { lesson: 'bluebook-queen-shut-in', printed: "14. Q. takes Q. R's Pawn.", shown: '14. Qxa2', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/PB1Q2PP/q4RK1 b - - 1 14', uci: 'a1a2' },
  { lesson: 'bluebook-queen-shut-in', printed: "15. Q. to K. Kt's 5th.", shown: '15. Qg5', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/qB1Q2PP/5RK1 w - - 0 15', uci: 'd2g5' },
  { lesson: 'bluebook-queen-shut-in', printed: "15. Knight to K's sq.", shown: '15. Ne8', fen: 'r1b2rk1/pp1p1ppp/5n2/2p3Q1/2N1P3/1P3P2/qB4PP/5RK1 b - - 1 15', uci: 'f6e8' },
  { lesson: 'bluebook-queen-shut-in', printed: "By playing the Queen to K. Kt's 5th", shown: 'By playing the Queen to g5', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/qB1Q2PP/5RK1 w - - 0 15', uci: 'd2g5' },
  // The two moves the note offers in place of 15. Qg5. The book gives no reply between them; the Rook's
  // move is read in the position after 15. Na5 b6 (any reply leaves f1 to a1 open).
  { lesson: 'bluebook-queen-shut-in', printed: "the Knight to Q. Rook's 5th sq.", shown: 'the Knight to a5', fen: 'r1b2rk1/pp1p1ppp/5n2/2p5/2N1P3/1P3P2/qB1Q2PP/5RK1 w - - 0 15', uci: 'c4a5' },
  { lesson: 'bluebook-queen-shut-in', printed: "the Rook to Q. Rook's square", shown: 'the Rook to a1', fen: 'r1b2rk1/p2p1ppp/1p3n2/N1p5/4P3/1P3P2/qB1Q2PP/5RK1 w - - 0 16', uci: 'f1a1' },
  { lesson: 'bluebook-queen-shut-in', printed: "16. Q. to King's 3d.", shown: '16. Qe3', fen: 'r1b1nrk1/pp1p1ppp/8/2p3Q1/2N1P3/1P3P2/qB4PP/5RK1 w - - 2 16', uci: 'g5e3' },
  { lesson: 'bluebook-queen-shut-in', printed: "16. K. R's Pawn to R's 3d.", shown: '16. h6', fen: 'r1b1nrk1/pp1p1ppp/8/2p5/2N1P3/1P2QP2/qB4PP/5RK1 b - - 3 16', uci: 'h7h6' },
  { lesson: 'bluebook-queen-shut-in', printed: "17. K. R's P. to R's 3d.", shown: '17. h3', fen: 'r1b1nrk1/pp1p1pp1/7p/2p5/2N1P3/1P2QP2/qB4PP/5RK1 w - - 0 17', uci: 'h2h3' },
  { lesson: 'bluebook-queen-shut-in', printed: "17. K. to his R's sq.", shown: '17. Kh8', fen: 'r1b1nrk1/pp1p1pp1/7p/2p5/2N1P3/1P2QP1P/qB4P1/5RK1 b - - 0 17', uci: 'g8h8' },
  { lesson: 'bluebook-queen-shut-in', printed: "18. K. B's Pawn to B's 4th.", shown: '18. f4', fen: 'r1b1nr1k/pp1p1pp1/7p/2p5/2N1P3/1P2QP1P/qB4P1/5RK1 w - - 1 18', uci: 'f3f4' },
  { lesson: 'bluebook-queen-shut-in', printed: "18. Q. Kt's Pawn to Kt's 3d.", shown: '18. b6', fen: 'r1b1nr1k/pp1p1pp1/7p/2p5/2N1PP2/1P2Q2P/qB4P1/5RK1 b - - 0 18', uci: 'b7b6' },
  // The same game at move 5: the check the note says should have come before the recapture, and its line.
  { lesson: 'bluebook-move-before-taking', printed: "4. Q's Pawn to Q's 4th.", shown: '4. d4', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P5/PP1P1PPP/RNBQK1NR w KQkq - 1 4', uci: 'd2d4' },
  { lesson: 'bluebook-move-before-taking', printed: "4. Pawn takes Q's Pawn.", shown: '4. exd4', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2BPP3/2P5/PP3PPP/RNBQK1NR b KQkq - 0 4', uci: 'e5d4' },
  { lesson: 'bluebook-move-before-taking', printed: "4. Queen's Pawn to Queen's 4th square", shown: '4. d4', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P5/PP1P1PPP/RNBQK1NR w KQkq - 1 4', uci: 'd2d4' },
  { lesson: 'bluebook-move-before-taking', printed: "5. K's B. takes K. B. Pawn (ch.)", shown: '5. Bxf7+', fen: 'r1bqk1nr/pppp1ppp/2n5/2b5/2BpP3/2P5/PP3PPP/RNBQK1NR w KQkq - 0 5', uci: 'c4f7' },
  { lesson: 'bluebook-move-before-taking', printed: '5. K. takes Bishop.', shown: '5. Kxf7', fen: 'r1bqk1nr/pppp1Bpp/2n5/2b5/3pP3/2P5/PP3PPP/RNBQK1NR b KQkq - 0 5', uci: 'e8f7' },
  { lesson: 'bluebook-move-before-taking', printed: "6. Queen to K. R's 5th (check).", shown: '6. Qh5+', fen: 'r1bq2nr/pppp1kpp/2n5/2b5/3pP3/2P5/PP3PPP/RNBQK1NR w KQ - 0 6', uci: 'd1h5' },
  { lesson: 'bluebook-move-before-taking', printed: "6. K. to his B's square.", shown: '6. Kf8', fen: 'r1bq2nr/pppp1kpp/2n5/2b4Q/3pP3/2P5/PP3PPP/RNB1K1NR b KQ - 1 6', uci: 'f7f8' },
  { lesson: 'bluebook-move-before-taking', printed: "7. Queen takes K's Bishop (check).", shown: '7. Qxc5+', fen: 'r1bq1knr/pppp2pp/2n5/2b4Q/3pP3/2P5/PP3PPP/RNB1K1NR w KQ - 2 7', uci: 'h5c5' },
  { lesson: 'bluebook-move-before-taking', printed: "the adverse Queen at King's Rook's 5th square", shown: 'the adverse Queen at h5', fen: 'r1bq2nr/pppp1kpp/2n5/2b5/3pP3/2P5/PP3PPP/RNBQK1NR w KQ - 0 6', uci: 'd1h5' },
  // Hoyle's Games Modernized (1909), the Giuoco Piano explained move by move. White's 21st move from Fig. 7
  // and the ten moves after it, and the capture Black threatens there (the same position, Black to move).
  { lesson: 'hoyle-defence', printed: '21. Q to K 2', shown: '21. Qe2', fen: '3r3r/1ppbqpk1/1pn2npp/4p3/4P2N/2P3NP/PPBQ1PP1/3R1RK1 w - - 0 6', uci: 'd2e2' },
  { lesson: 'hoyle-defence', printed: '21. ... B takes P', shown: '21. ... Bxh3', fen: '3r3r/1ppbqpk1/1pn2npp/4p3/4P2N/2P3NP/PPBQ1PP1/3R1RK1 b - - 0 6', uci: 'd7h3' },
  // From Fig. 8. "28. P takes Kt" and "29. Kt takes P" each stand twice (the note's variation and the game):
  // the same move in the same position both times.
  { lesson: 'hoyle-defence', printed: '28. P takes Kt', shown: '28. gxf5', fen: '3r4/1pp2p1k/1pn2npp/4pN2/2q1P3/P1P1Q1NP/1P3PP1/5RK1 b - - 0 1', uci: 'g6f5' },
  { lesson: 'hoyle-defence', printed: '29. Kt takes P', shown: '29. Nxf5', fen: '3r4/1pp2p1k/1pn2n1p/4pp2/2q1P3/P1P1Q1NP/1P3PP1/5RK1 w - - 0 2', uci: 'g3f5' },
  // The defence that loses, and how: the Queen to g3, then mate at g7 (read with White to move again after 30. Qg3).
  { lesson: 'hoyle-defence', printed: '29. Kt to Kt sq.', shown: '29. Ng8', fen: '3r4/1pp2p1k/1pn2n1p/4pN2/2q1P3/P1P1Q2P/1P3PP1/5RK1 b - - 0 2', uci: 'f6g8' },
  { lesson: 'hoyle-defence', printed: '30. Q to Kt 3', shown: '30. Qg3', fen: '3r2n1/1pp2p1k/1pn4p/4pN2/2q1P3/P1P1Q2P/1P3PP1/5RK1 w - - 1 3', uci: 'e3g3' },
  { lesson: 'hoyle-defence', printed: 'the mate with Q to Kt 7', shown: 'the mate with Qg7', fen: '3r2n1/1pp2p1k/1pn4p/4pN2/2q1P3/P1P3QP/1P3PP1/5RK1 w - - 2 3', uci: 'g3g7' },
  // The stop after "sq" also ends the sentence, so it is left where it is.
  { lesson: 'hoyle-defence', printed: '28. ... Kt to Kt sq', shown: '28. ... Ng8', fen: '3r4/1pp2p1k/1pn2npp/4pN2/2q1P3/P1P1Q1NP/1P3PP1/5RK1 b - - 0 1', uci: 'f6g8' },
  { lesson: 'hoyle-defence', printed: '29. Kt to K sq.', shown: '29. Ne8', fen: '3r4/1pp2p1k/1pn2n1p/4pN2/2q1P3/P1P1Q2P/1P3PP1/5RK1 b - - 0 2', uci: 'f6e8' },
  { lesson: 'hoyle-defence', printed: '29.... Kt to Kt sq.', shown: '29.... Ng8', fen: '3r4/1pp2p1k/1pn2n1p/4pN2/2q1P3/P1P1Q2P/1P3PP1/5RK1 b - - 0 2', uci: 'f6g8' },
  { lesson: 'hoyle-defence', printed: 'mate to follow at Kt 7', shown: 'mate to follow at g7', fen: '3r2n1/1pp2p1k/1pn4p/4pN2/2q1P3/P1P3QP/1P3PP1/5RK1 w - - 2 3', uci: 'g3g7' },
  { lesson: 'hoyle-defence', printed: '30. Q takes P: ch.', shown: '30. Qxh6+', fen: '3rn3/1pp2p1k/1pn4p/4pN2/2q1P3/P1P1Q2P/1P3PP1/5RK1 w - - 1 3', uci: 'e3h6' },
  { lesson: 'hoyle-defence', printed: '30. K to Kt sq.', shown: '30. Kg8', fen: '3rn3/1pp2p1k/1pn4Q/4pN2/2q1P3/P1P4P/1P3PP1/5RK1 b - - 0 3', uci: 'h7g8' },
  { lesson: 'hoyle-defence', printed: '31. Q to Kt 5: ch.', shown: '31. Qg5+', fen: '3rn1k1/1pp2p2/1pn4Q/4pN2/2q1P3/P1P4P/1P3PP1/5RK1 w - - 1 4', uci: 'h6g5' },
];

/** The books that write their moves in words: read by hand, never placed mechanically. */
const WORDS = new Set(['blue-book-of-chess-1910', 'hoyles-games-modernized-1909']);

/** The position with the other side to move (a null move): to read a move named for the side that just moved. */
function flipped(pos: Chess): Chess | null {
  const fen = makeFen(pos.toSetup()).split(' ');
  fen[1] = fen[1] === 'w' ? 'b' : 'w';
  fen[3] = '-';
  return fromFen(fen.join(' '));
}

function fromFen(fen: string): Chess | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const pos = Chess.fromSetup(setup.value);
  return pos.isErr ? null : pos.value;
}

/** A position's place in its game from the FEN's move number: 0 before White's first move, 1 before Black's, … */
function plyOf(fen: string): number {
  const parts = fen.split(' ');
  return 2 * ((Number(parts[5] ?? 1) || 1) - 1) + (parts[1] === 'b' ? 1 : 0);
}

/** The ply named by a move number written just before a move ("(2) ", "2. ", "1 ", "(2) ...., ", "5..."). */
function numberBefore(text: string, at: number): number | null {
  const before = text.slice(Math.max(0, at - 60), at);
  const m = before.match(/(?:\(\s*(\d+)\s*\)|(?:^|[\s;,(])(\d+)\s*(\.*))\s*(\.{3,8}\s*,?\s*)?$/);
  if (!m) return null;
  const dots = (m[3] ?? '').length;
  if (m[2] && dots === 0) {
    // A bare number is a move number unless it is the square of the move before ("Kt - K B 3   P - Q 3").
    const head = before.slice(0, m.index! + m[0].indexOf(m[2])).trimEnd();
    if (/(?:^|\s)(?:K|Q|B|R|Kt|[KQ] ?(?:B|R|Kt))$|\d$/.test(head)) return null;
  }
  const n = Number(m[1] ?? m[2]);
  if (!(n >= 1 && n <= 80)) return null;
  return 2 * (n - 1) + (m[4] || dots >= 3 ? 1 : 0);
}

/** Inside a parenthesis that is not a move number: an aside, never the game. */
function aside(text: string, at: number): boolean {
  const open = text.lastIndexOf('(', at);
  if (open < 0 || text.lastIndexOf(')', at) > open) return false;
  return !/^\(\s*\d+\s*\)?$/.test(text.slice(open, at).trim());
}

export interface Unresolved { step: number; token: string; text: string }
/** A move placed in a position: the review record (every placed move is checked by a test). */
export interface Placed { step: number; token: string; san: string; fen: string }

const cache = new WeakMap<Lesson, { lesson: Lesson; unresolved: Unresolved[]; placed: Placed[] }>();

/** The lesson with its moves in modern notation, the moves left as printed, and every move placed. */
export function modernLesson(lesson: Lesson): { lesson: Lesson; unresolved: Unresolved[]; placed: Placed[] } {
  const hit = cache.get(lesson);
  if (hit) return hit;
  const dialect = WORDS.has(lesson.sourceId) ? 'words' : lesson.sourceId.startsWith('capablanca') || lesson.sourceId === 'lasker-chess-strategy-1915' ? 'descriptive' : 'lasker';
  const anchors = lesson.steps.flatMap((s) => (s.type === 'text' ? [] : [s.fen, ...('diagramFen' in s && typeof s.diagramFen === 'string' ? [s.diagramFen] : [])]));
  let line = new Map<number, Chess>([[0, fromFen(START)!]]);
  let cur = 0;
  const earlier: Map<number, Chess>[] = [];
  const unresolved: Unresolved[] = [];
  const placed: Placed[] = [];

  /** `question`: the text leads into a question whose position and answer are known. */
  const convert = (raw: string, step: number, question?: { fen: string; move: string }): string => {
    const text = READINGS.reduce((t, r) => (r.lesson === lesson.id ? t.split(r.printed).join(r.shown) : t), raw);
    const found = find(text, dialect);
    const pieces: string[] = [];
    let last = 0;
    let lastPlacedEnd: number | null = null;
    // "Qxe4 mate": where the book writes the word, the sign is not added as well.
    const written = (san: string, f: Found) => (/^\s*(?:mate|checkmate)\b/i.test(text.slice(f.end)) ? san.replace(/[+#]$/, '') : san) + f.marks + (f.tail ?? '');
    let lastTokenEnd: number | null = null;
    found.forEach((f) => {
      // In a move list ("(2) Rxe8+, Qg8;") a move is a game move, never a move named in a sentence.
      const inList = lastTokenEnd !== null && listGap(text.slice(lastTokenEnd, f.start));
      lastTokenEnd = f.end;
      const numbered = numberBefore(text, f.start);
      // Asides in brackets between two moves do not break the game: "R-h5 (threatening Qxh7), Pxh5".
      const continues = numbered === null && lastPlacedEnd !== null && listGap(text.slice(lastPlacedEnd, f.start));
      const isAside = aside(text, f.start);
      // The narrated positions this move may stand in, in order; the first where it fits is taken.
      const candidates: { pos: Chess; ply: number; from: 'line' | 'other' }[] = [];
      if (!isAside) {
        if (numbered !== null) {
          const inLine = line.get(numbered);
          if (inLine) candidates.push({ pos: inLine, ply: numbered, from: 'line' });
          for (const old of [...earlier].reverse()) {
            const p = old.get(numbered);
            if (p) candidates.push({ pos: p, ply: numbered, from: 'other' });
          }
          for (const fen of anchors) {
            const p = plyOf(fen) === numbered ? fromFen(fen) : null;
            if (p) candidates.push({ pos: p, ply: numbered, from: 'other' });
          }
        } else if (continues) {
          const p = line.get(cur);
          if (p) candidates.push({ pos: p, ply: cur, from: 'line' });
        }
      }
      let at: { pos: Chess; ply: number; from: 'line' | 'other' } | null = null;
      let got: { move: NormalMove; san: string } | null = null;
      for (const c of candidates) {
        got = place(c.pos, f);
        if (got) {
          at = c;
          break;
        }
      }
      // In the lead-in to a question: the move that leads to the question's position, or the question's
      // own answer — both checked exactly against the question's board.
      if (!got && !isAside && question) {
        const target = question.fen.split(' ').slice(0, 2).join(' ');
        const qpos = fromFen(question.fen);
        const own = qpos ? place(qpos, f) : null;
        const uci = (m: NormalMove) => `${'abcdefgh'[squareFile(m.from)]}${squareRank(m.from) + 1}${'abcdefgh'[squareFile(m.to)]}${squareRank(m.to) + 1}`;
        if (own && uci(own.move) === question.move.slice(0, 4)) got = own;
        else {
          for (const l of [line, ...[...earlier].reverse()]) {
            for (const [ply, pos] of l) {
              for (const m of legalMoves(pos).filter((x) => fits(pos, x, f.spec))) {
                const after = pos.clone();
                after.play(m as Move);
                if (makeFen(after.toSetup()).split(' ').slice(0, 2).join(' ') === target) {
                  got = { move: m, san: makeSan(pos, m as Move) };
                  at = { pos, ply, from: 'other' };
                  break;
                }
              }
              if (got) break;
            }
            if (got) break;
          }
        }
        if (got && !at) {
          const out = written(got.san, f);
          placed.push({ step, token: text.slice(f.start, f.end), san: got.san, fen: question.fen });
          pieces.push(text.slice(last, f.start), out);
          last = f.end;
          lastPlacedEnd = null;
          return;
        }
      }
      let out: string | null = null;
      if (!got && !isAside && numbered === null && !continues && !inList) {
        // A move named in a sentence: the side to move or the other; if both could, the sentence says.
        const here = line.get(cur);
        const other = here ? flipped(here) : null;
        const mine = here ? place(here, f) : null;
        const theirs = other ? place(other, f) : null;
        const said = PROSE_SIDE.find((p) => p.lesson === lesson.id && text.includes(p.phrase) && p.phrase.includes(text.slice(f.start, f.end)));
        let g: { move: NormalMove; san: string } | null = null;
        let now: Chess | null = null;
        if (said) [g, now] = said.side === here?.turn ? [mine, here] : [theirs, other];
        else if (mine && !theirs) [g, now] = [mine, here!];
        else if (theirs && !mine) [g, now] = [theirs, other];
        else if (mine && theirs && mine.san === theirs.san) [g, now] = [mine, here!];
        if (g && now) {
          placed.push({ step, token: text.slice(f.start, f.end), san: g.san, fen: makeFen(now.toSetup()) });
          pieces.push(text.slice(last, f.start), written(g.san, f));
          last = f.end;
          return;
        }
      }
      if (got && at) {
        out = written(got.san, f);
        placed.push({ step, token: text.slice(f.start, f.end), san: got.san, fen: makeFen(at.pos.toSetup()) });
        const after = at.pos.clone();
        after.play(got.move as Move);
        if (at.from === 'other') {
          earlier.push(line);
          line = new Map([[at.ply, at.pos]]);
        } else if (line.has(at.ply + 1)) {
          // Another move at the same point (an alternative): a branch; the main line is kept for later.
          earlier.push(line);
          const keep = at.ply;
          line = new Map([...line].filter(([p]) => p <= keep));
        }
        line.set(at.ply + 1, after);
        cur = at.ply + 1;
        lastPlacedEnd = f.end;
      } else {
        if (!isAside) lastPlacedEnd = null;
        if (f.plain) out = f.plain + (f.check ? '+' : '') + f.marks;
        else unresolved.push({ step, token: text.slice(f.start, f.end), text: text.slice(Math.max(0, f.start - 40), f.end + 20) });
      }
      if (out !== null) {
        pieces.push(text.slice(last, f.start), out);
        last = f.end;
      }
    });
    pieces.push(text.slice(last));
    return pieces.join('');
  };

  const follow = (fen: string, moves: string[] = []) => {
    let pos = fromFen(fen);
    if (!pos) return;
    let ply = plyOf(fen);
    for (const uci of moves) {
      const m = legalMoves(pos).find((x) => `${'abcdefgh'[squareFile(x.from)]}${squareRank(x.from) + 1}${'abcdefgh'[squareFile(x.to)]}${squareRank(x.to) + 1}` === uci.slice(0, 4));
      if (!m) break;
      pos = pos.clone();
      pos.play(m as Move);
      ply++;
    }
    earlier.push(line);
    line = new Map([[ply, pos]]);
    cur = ply;
  };
  const steps: LessonStep[] = lesson.steps.map((s, i) => {
    if (s.type === 'text') return { ...s, paragraphs: s.paragraphs.map((p) => convert(p, i)) };
    if (s.type === 'board') {
      follow(s.fen);
      return s;
    }
    const before = s.before?.map((p) => convert(p, i, s.moves[0] ? { fen: s.fen, move: s.moves[0] } : undefined));
    // The question's own moves happen before the text that follows it.
    follow(s.fen, s.moves);
    // The text after it may name the answer just played ("Q - Q Kt 3 wins a Pawn."): the same check.
    return { ...s, ...(before ? { before } : {}), after: s.after.map((p) => convert(p, i, s.moves[0] ? { fen: s.fen, move: s.moves[0] } : undefined)) };
  });
  const result = { lesson: { ...lesson, steps, ...(unresolved.length === 0 ? { notationNote: undefined } : {}) }, unresolved, placed };
  cache.set(lesson, result);
  return result;
}
