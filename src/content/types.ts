export interface Source {
  id: string;
  title: string;
  author: string;
  provider: string;
  url: string;
  permission: 'link' | 'cc0' | 'licensed' | 'user-authored' | 'public-domain-reviewed' | 'cc-by-sa';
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
  /** The fixed line a named position of this topic is asked with (ADR-083): "Find the fork." An instruction, not teaching. */
  task?: string;
}

interface PositionStep {
  fen: string;
  orientation: 'white' | 'black';
  diagram?: number;
  /** The position is the diagram plus these moves from the text, not the diagram itself. */
  afterDiagramMoves?: string[];
  fromMoves?: string[];
  /** The diagram as printed, when the position is that diagram after `afterDiagramMoves`. */
  diagramFen?: string;
  /** The source's own caption of the diagram, word for word (an open text, ADR-083). */
  caption?: string;
  /** Arrows drawn on the diagram, from a piece to what it attacks (held against the rules library by src/content/topic.test.ts). */
  arrows?: [string, string][];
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
  /** A guided position (ADR-083): the other side's answer to the asked move (UCI), played after it. */
  reply?: string;
  /** A guided position: what it is about, for the arrows after the move (to what the moved piece still attacks). */
  pattern?: 'fork';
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
  /** An open text (ADR-083): the file is under the source's licence. */
  licence?: 'CC-BY-SA-4.0';
  attribution?: { article: string; revision: number; date: string; url: string; licenceUrl: string };
  /** The topic loop (ADR-083): three positions solved with the pattern named, after the reading. */
  guided?: HandStep[];
  /** Three others, for when the topic comes back. */
  guidedAgain?: HandStep[];
  /** Further reading on other sites, shown folded at the end. */
  readMore?: { title: string; url: string }[];
}
