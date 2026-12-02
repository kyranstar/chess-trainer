export interface Source {
  id: string;
  title: string;
  author: string;
  provider: string;
  url: string;
  permission: 'link' | 'cc0' | 'licensed' | 'user-authored' | 'public-domain-reviewed';
  licenseNotes: string;
  jurisdiction?: string;
  onlineRequired: boolean;
}

export interface LessonLink {
  sourceId: 'lichess-practice' | 'chesscom-lessons' | 'chessreps';
  title: string;
  author?: string;
  level?: string;
  url: string;
  fallbackUrl?: string;
  access: string;
  verified: string;
  note?: string;
}

export type Assessment =
  | { kind: 'unseen-puzzles'; themes: string[] }
  | { kind: 'opening-puzzles'; openings: string[]; note?: string }
  | { kind: 'kpk-playout'; note?: string }
  | { kind: 'none-yet'; reason?: string };

export interface Concept {
  id: string;
  title: string;
  area: string;
  order: number;
  week: number | null;
  prereqs: string[];
  descriptionTheme: string | null;
  themes: string[];
  localLessons: string[];
  links: LessonLink[];
  assessment: Assessment;
  stepsMethod: string | null;
  revision: number;
  /**
   * Who the topic is for, when it is not for everyone (ADR-067): the rules of the game are put
   * in the day's plan only for someone who said they are new to chess. Anyone can open it in Learn.
   */
  audience?: 'new-to-chess';
}

interface PositionStep {
  fen: string;
  orientation: 'white' | 'black';
  diagram?: number;
  /** The position is the diagram plus these moves from the text, not the diagram itself. */
  afterDiagramMoves?: string[];
  fromMoves?: string[];
}
export type LessonStep =
  | { type: 'text'; paragraphs: string[] }
  | ({ type: 'board' } & PositionStep)
  | ({ type: 'try'; moves: string[]; before?: string[]; after: string[] } & PositionStep);

/**
 * A rule of the game learned by making the move (ADR-079): the board shows what a piece may
 * do and the rules library is the judge. The words are the app's own, not a book's, and state
 * rules only; `src/learn/byHand.test.ts` holds each of them against the rules library.
 */
export interface HandStep {
  fen: string;
  orientation: 'white' | 'black';
  /** The rule, in a line or two, above the board. */
  say: string[];
  /** What to do, under the board. */
  task: string;
  /** The moves that do it (UCI), or any legal move. */
  accept: string[] | 'any';
  /** Squares marked on the board. */
  marks?: string[];
  /** Pieces to ring: the piece a task names. */
  rings?: string[];
  /**
   * A position with one unprotected piece to take (ADR-080): what the move won, and what a
   * different move led to, are said in sentences worked out on the position (`learn/capture.ts`).
   */
  capture?: boolean;
  /** The Lichess puzzle the position is from (CC0), for the source line. */
  puzzle?: string;
  /** The move that led here, shown on the board (the pawn that has just moved two squares). */
  lastMove?: string;
  /** Said once the move is made, when the board has something to name ("Checkmate."). */
  after?: string;
}

export interface Lesson {
  id: string;
  conceptId: string;
  sourceId: string;
  title: string;
  locator: string;
  revision: number;
  estMinutes: number;
  notationNote?: string;
  review: { textCheck: string; moveCheck: string; ownerReview: 'pending' | 'approved' };
  steps: LessonStep[];
  /** A lesson done on the board instead of read (ADR-079); `steps` is then empty. */
  byHand?: HandStep[];
}
