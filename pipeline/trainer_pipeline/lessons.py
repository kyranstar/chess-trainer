"""Mechanical validation of local lessons (content/lessons/*.json).

A local lesson is a verbatim excerpt of a rights-cleared human-written text plus the
positions that text discusses. Nothing here writes instructional prose. The validator
proves, for each lesson:

  * every paragraph is a verbatim substring of the registered source text
    (whitespace-insensitive), so no paraphrase or generated text can slip in;
  * every diagram position equals the diagram printed in the source;
  * every position reached "from the opening moves" is reproduced by replaying them;
  * every move the learner is asked to find is legal, and the engine's view of it is
    recorded as evidence (best move, expected-score before/after).

    uv run python -m trainer_pipeline.lessons            # validate + write evidence
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import chess
import chess.engine

from .puzzles import win_percent

REPO = Path(__file__).resolve().parents[2]
CONTENT = REPO / "content"
RAW_TEXTS = REPO / "data" / "raw" / "gutenberg"
EVIDENCE_OUT = CONTENT / "verification" / "lessons.json"

ENGINE_NODES = 400_000
#: A move the learner must find has to be the engine's first choice, or within this many
#: expected-score points of it (several moves can win; the author's must be one of them).
MAX_LOSS_WP = 5.0

#: How many of the engine's top moves are examined as possible equals of the text's move.
ALT_CANDIDATES = 5

_ASCII_PIECE = {"K": "k", "Q": "q", "R": "r", "B": "b", "Kt": "n", "P": "p"}


class LessonError(ValueError):
    pass


def squash(s: str) -> str:
    """Remove all whitespace: comparison key for 'is this text verbatim?'."""
    return re.sub(r"\s+", "", s)


def source_text(source: dict) -> str:
    path = RAW_TEXTS / source["localFile"]
    if not path.exists():
        raise LessonError(f"source text {path} missing; run `python -m trainer_pipeline.fetch_sources`")
    return path.read_text(encoding="utf-8")


def lasker_diagram(text: str, number: int) -> str:
    """Board part of the FEN for diagram <n> in the Gutenberg e-texts of Edward Lasker's two
    books: 'DIAGRAM <n>' in Chess and Checkers (1918), 'Diag. <n>' in Chess Strategy (1915).

    Both e-texts draw boards in ASCII with ^ for White and # for Black; the caption follows
    the board on a line of its own."""
    # The 1915 caption is matched only where it stands indented on its own line, so that a line of
    # running text that happens to end "... Diagram 58." is never taken for a caption.
    m = re.search(rf"^\s*DIAGRAM +{number}\.?\s*$|^[ \t]{{8,}}(?:Diag\.|Diagram) +{number}\.?[ \t]*\r?$", text, re.M)
    if not m:
        raise LessonError(f"DIAGRAM {number} not found")
    rows = re.findall(r"^\s*([1-8]) \|(.*)\|\s*$", text[: m.start()], re.M)[-8:]
    if [r[0] for r in rows] != list("87654321"):
        raise LessonError(f"DIAGRAM {number}: could not read eight ranks")
    fen_rows = []
    for _, body in rows:
        cells = body.split("|")
        if len(cells) != 8:
            raise LessonError(f"DIAGRAM {number}: rank has {len(cells)} cells")
        out, empty = "", 0
        for cell in cells:
            c = cell.strip()
            if not c:
                empty += 1
                continue
            if empty:
                out += str(empty)
                empty = 0
            colour, name = c[0], c[1:]
            if colour not in "^#" or name not in _ASCII_PIECE:
                raise LessonError(f"DIAGRAM {number}: unknown cell {c!r}")
            ch = _ASCII_PIECE[name]
            out += ch.upper() if colour == "^" else ch
        if empty:
            out += str(empty)
        fen_rows.append(out)
    return "/".join(fen_rows)


def _fen_rows(cells_by_rank: list[list[str]], piece_of, label: str) -> str:
    """Eight ranks of eight cells (top rank first) as the board part of a FEN. `piece_of` reads one
    non-empty cell and returns its FEN letter, or None for a cell that is not a chessman."""
    if len(cells_by_rank) != 8:
        raise LessonError(f"{label}: could not read eight ranks")
    fen_rows = []
    for cells in cells_by_rank:
        if len(cells) != 8:
            raise LessonError(f"{label}: rank has {len(cells)} cells")
        out, empty = "", 0
        for cell in cells:
            c = cell.strip()
            if not c:
                empty += 1
                continue
            if empty:
                out += str(empty)
                empty = 0
            ch = piece_of(c)
            if ch is None:
                raise LessonError(f"{label}: unknown cell {c!r}")
            out += ch
        if empty:
            out += str(empty)
        fen_rows.append(out)
    return "/".join(fen_rows)


def _section(text: str, start: str, end: str, label: str) -> str:
    """The part of an e-text between two heading lines, each of which must stand exactly once."""
    a = list(re.finditer(start, text, re.M))
    b = list(re.finditer(end, text, re.M))
    if len(a) != 1 or len(b) != 1 or a[0].end() > b[0].start():
        raise LessonError(f"{label}: section headings not found exactly once")
    return text[a[0].end(): b[0].start()]


def blue_book_diagram(text: str, number: int) -> str:
    """Board part of the FEN for diagram 'No. <n>.' of Chapter I of The Blue Book of Chess (1910).

    The e-text numbers its diagrams three times over (Chapter I, the endings, the problems), so
    only Chapter I is read: a number names one board there and nowhere else. The caption stands
    on a line of its own *above* the board ("No. 8.", once "No. 11" without the stop), then
    "BLACK.", eight ranks, "WHITE.". A cell is a letter, with `*` after it for a black man; the
    transcriber writes N for the Knight. A board that carries anything else (the figures 1 to 8
    that mark squares in the diagrams of how the men move) is refused."""
    label = f"DIAGRAM {number}"
    chapter = _section(text, r"^[ \t]*CHAPTER I\.[ \t]*$", r"^[ \t]*CHAPTER II\.[ \t]*$", label)
    caps = list(re.finditer(rf"^[ \t]*No\. +{number}\.?[ \t]*$", chapter, re.M))
    if len(caps) != 1:
        raise LessonError(f"{label} not found")
    rest = chapter[caps[0].end():]
    foot = re.search(r"^[ \t]*WHITE\.\]?[ \t]*$", rest, re.M)
    nxt = re.search(r"^[ \t]*No\. +\d+\.?[ \t]*$", rest, re.M)
    if not foot or (nxt and nxt.start() < foot.start()):
        raise LessonError(f"{label}: could not read eight ranks")
    block = rest[: foot.start()]
    if not re.search(r"^[ \t]*BLACK\.[ \t]*$", block, re.M):
        raise LessonError(f"{label}: could not read eight ranks")
    rows = re.findall(r"^[^|\n]*\|((?:[^|\n]{3}\|){8})[^|\n]*$", block, re.M)

    def piece_of(c: str) -> str | None:
        m = re.fullmatch(r"([KQRBNP])(\*?)", c)
        return None if not m else (m.group(1).lower() if m.group(2) else m.group(1))

    return _fen_rows([r[:-1].split("|") for r in rows], piece_of, label)


def hoyle_diagram(text: str, number: int) -> str:
    """Board part of the FEN for 'FIG. <n>.' of the chess article of Hoyle's Games Modernized (1909).

    Other games in the book number their figures from 1 as well, so only the chess article is
    read (from its heading "CHESS." to the heading "DRAUGHTS."). The caption follows the board;
    cells are written as in the Lasker e-texts (^ White, # Black, Kt the Knight), without rank
    numbers, between "Black." above and "White." below."""
    label = f"DIAGRAM {number}"
    article = _section(text, r"^CHESS\..*$", r"^DRAUGHTS\.[ \t]*$", label)
    caps = list(re.finditer(rf"^[ \t]*FIG\. +{number}\.", article, re.M))
    if len(caps) != 1:
        raise LessonError(f"{label} not found")
    before = article[: caps[0].start()]
    head = list(re.finditer(r"^[ \t]*Black\.[ \t]*$", before, re.M))
    foot = list(re.finditer(r"^[ \t]*White\.[ \t]*$", before, re.M))
    prev = list(re.finditer(r"^[ \t]*FIG\. +\d+\.", before, re.M))
    if not head or not foot or foot[-1].start() < head[-1].start() or (prev and prev[-1].start() > head[-1].start()):
        raise LessonError(f"{label}: could not read eight ranks")
    block = before[head[-1].end(): foot[-1].start()]
    rows = re.findall(r"^[ \t]*\|((?:[^|\n]{4}\|){8})[ \t]*$", block, re.M)

    def piece_of(c: str) -> str | None:
        if c[0] not in "^#" or c[1:] not in _ASCII_PIECE:
            return None
        ch = _ASCII_PIECE[c[1:]]
        return ch.upper() if c[0] == "^" else ch

    return _fen_rows([r[:-1].split("|") for r in rows], piece_of, label)


#: How each book's e-text draws its boards. A book not named here is read as the Lasker e-texts are.
_LINK_PIPED = re.compile(r"\[\[([^\[\]|]*)\|([^\[\]]*)\]\]")
_LINK = re.compile(r"\[\[([^\[\]]*)\]\]")
_TEMPLATE = re.compile(r"\{\{([^{}]*)\}\}")
_DIAGRAM_NAMES = ("chess diagram", "chess diagram small")


def _unlink(s: str) -> str:
    """Wiki links to the words they show: [[a|b]] is b, [[a]] is a."""
    return _LINK.sub(lambda m: m.group(1), _LINK_PIPED.sub(lambda m: m.group(2), s))


def _diagram_params(inner: str) -> list[str]:
    return [p.strip() for p in inner.split("|")]


def render_wikitext(raw: str) -> str:
    """The words of a Wikipedia revision as a reader sees them, for the verbatim check: comments,
    references and tags dropped; links as their words; {{chessgloss|...}} as its words; each chess
    diagram as its title and caption; every other template dropped; bold and italic marks dropped."""
    s = re.sub(r"<!--.*?-->", "", raw, flags=re.S)
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"<[^>]+>", "", s)
    s = _unlink(s)

    def template(m: re.Match) -> str:
        parts = m.group(1).split("|")
        name = parts[0].strip().lower()
        if name == "chessgloss":
            return parts[-1].strip()
        if name in _DIAGRAM_NAMES:
            params = _diagram_params(m.group(1))
            return f"\n{params[2]}\n{params[-1]}\n" if len(params) >= 68 else ""
        return ""

    while True:
        t = _TEMPLATE.sub(template, s)
        if t == s:
            break
        s = t
    return s.replace("'''", "").replace("''", "")


def wikipedia_diagram(raw: str, number: int) -> str:
    """Board part of the FEN of the n-th (1-based) {{Chess diagram}} or {{Chess diagram small}} of a
    revision: alignment, title, 64 cells from a8 to h1, caption. A cell such as "nl" (white knight) or
    "kd" (black king) is a piece; any other cell is an empty square."""
    found = [m.start() for m in re.finditer(r"\{\{\s*Chess diagram(?: small)?\s*\n?\|", raw, re.I)]
    if len(found) < number:
        raise LessonError(f"Chess diagram {number} not found")
    start, depth, i = found[number - 1], 0, found[number - 1]
    while i < len(raw):
        if raw.startswith("{{", i):
            depth, i = depth + 1, i + 2
        elif raw.startswith("}}", i):
            depth, i = depth - 1, i + 2
            if depth == 0:
                break
        else:
            i += 1
    params = _diagram_params(_unlink(raw[start + 2 : i - 2]))
    if len(params) < 68:
        raise LessonError(f"Chess diagram {number}: {len(params)} fields, not 64 cells")
    cells = params[3:67]

    def piece_of(c: str) -> str | None:
        if re.fullmatch(r"[kqrbnp][ld]", c):
            return c[0].upper() if c[1] == "l" else c[0]
        return None

    rows = [[c if piece_of(c) else "" for c in cells[r * 8 : r * 8 + 8]] for r in range(8)]
    return _fen_rows(rows, piece_of, f"Chess diagram {number}")


#: The fork test of src/games/motifs.ts (isForkMove), for choosing positions: after the move the moved
#: piece attacks two or more of the other side's pieces, each the king, undefended, or worth more.
_VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}


def fork_targets(board: chess.Board, move: chess.Move) -> list[str]:
    after = board.copy(stack=False)
    after.push(move)
    piece = after.piece_at(move.to_square)
    if piece is None:
        return []
    out = []
    for sq in after.attacks(move.to_square):
        t = after.piece_at(sq)
        if t is None or t.color == piece.color:
            continue
        if t.piece_type == chess.KING or _VALUE[t.piece_type] > _VALUE[piece.piece_type] or not after.attackers(t.color, sq):
            out.append(chess.square_name(sq))
    return sorted(out)


DIAGRAM_READERS = {
    "blue-book-of-chess-1910": blue_book_diagram,
    "hoyles-games-modernized-1909": hoyle_diagram,
}


def source_diagram(source_id: str, text: str, number: int) -> str:
    """Board part of the FEN for diagram <n> of a registered book, read the way that book prints it."""
    return DIAGRAM_READERS.get(source_id, lasker_diagram)(text, number)


def board_from_step(step: dict, where: str) -> chess.Board:
    board = chess.Board(step["fen"])
    if not board.is_valid():
        raise LessonError(f"{where}: invalid position {step['fen']} ({board.status()!r})")
    return board


def check_position(step: dict, text: str, where: str, read_diagram=lasker_diagram) -> chess.Board:
    board = board_from_step(step, where)
    if "diagram" in step:
        want = read_diagram(text, step["diagram"])
        base = chess.Board(step["fen"])
        # A diagram may be shown after some moves from the text have been played.
        if step.get("afterDiagramMoves"):
            base = chess.Board(step["diagramFen"])
            for san in step["afterDiagramMoves"]:
                base.push_san(san)
            if base.board_fen() != board.board_fen() or base.turn != board.turn:
                raise LessonError(f"{where}: afterDiagramMoves do not lead to fen")
            base = chess.Board(step["diagramFen"])
        if base.board_fen() != want:
            raise LessonError(f"{where}: board {base.board_fen()} != source diagram {step['diagram']} {want}")
    if "fromMoves" in step:
        b = chess.Board()
        for san in step["fromMoves"]:
            try:
                b.push_san(san)
            except ValueError as e:
                raise LessonError(f"{where}: fromMoves illegal at {san}") from e
        if b.board_fen() != board.board_fen() or b.turn != board.turn or b.castling_rights != board.castling_rights:
            raise LessonError(f"{where}: fromMoves lead to {b.fen()} not {board.fen()}")
    return board


def sound_alternatives(board: chess.Board, move: chess.Move, engine: chess.engine.SimpleEngine, best_wp: float) -> list[dict]:
    """Other moves that pass the same test as the text's move.

    The learner is asked for the move the text plays. Where another move is just as good,
    playing it is not a mistake and the app must not record one. If the text's move mates,
    only another mate is its equal. Otherwise each of the engine's top candidates is searched
    on its own, exactly as the text's move was, and kept if it is within MAX_LOSS_WP of the
    best move."""
    solver = board.turn
    after = board.copy(stack=False)
    after.push(move)
    out: list[dict] = []
    if after.is_checkmate():
        for m in board.legal_moves:
            if m == move:
                continue
            b = board.copy(stack=False)
            b.push(m)
            if b.is_checkmate():
                out.append({"uci": m.uci(), "san": board.san(m), "winPct": 100.0})
        return out
    infos = engine.analyse(board, chess.engine.Limit(nodes=ENGINE_NODES), multipv=ALT_CANDIDATES)
    for info in infos:
        cand = info["pv"][0]
        if cand == move:
            continue
        b = board.copy(stack=False)
        b.push(cand)
        if b.is_checkmate():
            wp = 100.0
        elif b.is_game_over():
            wp = 50.0
        else:
            wp = win_percent(engine.analyse(b, chess.engine.Limit(nodes=ENGINE_NODES), multipv=1)[0]["score"], solver)
        if best_wp - wp <= MAX_LOSS_WP:
            out.append({"uci": cand.uci(), "san": board.san(cand), "winPct": round(wp, 1)})
    return sorted(out, key=lambda a: a["uci"])


CAPTURE_DEPTH = 18
CAPTURE_MARGIN_CP = 200
_WORTH = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}


def unprotected_capture_problem(board: chess.Board, move: chess.Move) -> str | None:
    """Why a position is not a plain "capture the unprotected piece" (ADR-080), or None.

    The criteria, all counted from the board: the solver is not in check; the move takes a
    piece (not a pawn, not in passing, not by promoting); material is within a pawn of level
    before it; nothing can take back on that square; it gives no check; afterwards the other
    side has no check, no promotion and no capture of a piece; no pawn of either side stands
    within two steps of promoting; and no other capture wins material by the count (each is
    taken back by the other side, and gives up at least as much as it takes).
    """
    def material(color: bool) -> int:
        return sum(_WORTH[p.piece_type] for p in board.piece_map().values() if p.color == color)

    if board.is_check():
        return "the solver is in check"
    if not board.is_capture(move) or board.is_en_passant(move) or move.promotion:
        return f"{move.uci()} is not a plain capture"
    victim = board.piece_at(move.to_square)
    if victim is None or victim.piece_type == chess.PAWN:
        return f"{move.uci()} takes a pawn, not a piece"
    if abs(material(chess.WHITE) - material(chess.BLACK)) > 1:
        return "material is not level before the capture"
    for square, piece in board.piece_map().items():
        if piece.piece_type == chess.PAWN and (chess.square_rank(square) >= 5 if piece.color else chess.square_rank(square) <= 2):
            return f"a pawn on {chess.square_name(square)} is close to promoting"
    after = board.copy()
    after.push(move)
    if after.is_check() or after.is_game_over():
        return f"{move.uci()} gives check or ends the game"
    for reply in after.legal_moves:
        if reply.to_square == move.to_square:
            return f"{after.san(reply)} takes back"
        if after.gives_check(reply) or reply.promotion:
            return f"the reply {after.san(reply)} is a check or a promotion"
        if after.is_capture(reply) and not after.is_en_passant(reply) and after.piece_at(reply.to_square).piece_type != chess.PAWN:  # type: ignore[union-attr]
            return f"the reply {after.san(reply)} takes a piece"
    for other in board.legal_moves:
        if other == move or not board.is_capture(other):
            continue
        taken = chess.PAWN if board.is_en_passant(other) else board.piece_at(other.to_square).piece_type  # type: ignore[union-attr]
        giver = board.piece_at(other.from_square).piece_type  # type: ignore[union-attr]
        then = board.copy()
        then.push(other)
        if not any(r.to_square == other.to_square for r in then.legal_moves) or _WORTH[giver] < _WORTH[taken]:
            return f"another capture, {board.san(other)}, also wins material"
    return None


def singled_out(board: chess.Board, uci: str, engine: chess.engine.SimpleEngine, where: str) -> tuple[int, int | None]:
    """The engine's first choice must be `uci`, by CAPTURE_MARGIN_CP or more at CAPTURE_DEPTH: the
    scores of the first and second choice."""
    engine.protocol.send_line("ucinewgame")  # type: ignore[attr-defined]
    lines = engine.analyse(board, chess.engine.Limit(depth=CAPTURE_DEPTH), multipv=2)
    cp = [line["score"].pov(board.turn).score(mate_score=100000) for line in lines]
    best = lines[0]["pv"][0].uci()
    gap = cp[0] - cp[1] if len(cp) > 1 else None
    if best != uci or (gap is not None and gap < CAPTURE_MARGIN_CP):
        raise LessonError(f"{where}: the engine does not single out {uci} (best {best}, margin {gap})")
    return cp[0], cp[1] if len(cp) > 1 else None


def check_guided(step: dict, where: str, engine: chess.engine.SimpleEngine | None) -> dict | None:
    """A guided position (ADR-083): a Lichess puzzle (CC0) asked with the topic's task line. Legal,
    one move asked, the reply legal after it, the pattern on the board, and with an engine the move
    is the best by a clear margin."""
    board = chess.Board(step["fen"])
    if not board.is_valid():
        raise LessonError(f"{where}: not a legal position: {step['fen']}")
    if len(step["accept"]) != 1:
        raise LessonError(f"{where}: a guided position asks for one move")
    move = chess.Move.from_uci(step["accept"][0])
    if move not in board.legal_moves:
        raise LessonError(f"{where}: illegal move {move.uci()} in {board.fen()}")
    if step.get("pattern") == "fork" and len(fork_targets(board, move)) < 2:
        raise LessonError(f"{where}: {move.uci()} is not a fork")
    if step.get("reply"):
        after = board.copy(stack=False)
        after.push(move)
        reply = chess.Move.from_uci(step["reply"])
        if reply not in after.legal_moves:
            raise LessonError(f"{where}: illegal reply {step['reply']}")
        if reply.to_square == move.to_square:
            raise LessonError(f"{where}: the reply takes the piece that forks")
    if engine is None:
        return None
    cp, next_cp = singled_out(board, move.uci(), engine, where)
    return {"fen": board.fen(), "puzzle": step.get("puzzle"), "moves": [{"uci": move.uci(), "verdict": f"the {step.get('pattern', 'pattern')}; best by a clear margin", "cp": cp, "bestCp": cp, "nextCp": next_cp, "depth": CAPTURE_DEPTH}]}


def validate_lesson(lesson: dict, sources: dict[str, dict], engine: chess.engine.SimpleEngine | None) -> dict:
    lid = lesson["id"]
    source = sources.get(lesson["sourceId"])
    if not source:
        raise LessonError(f"{lid}: unknown source {lesson['sourceId']}")
    if source["permission"] not in {"public-domain-reviewed", "cc0", "licensed", "user-authored", "cc-by-sa"}:
        raise LessonError(f"{lid}: source {source['id']} is not cleared for local content")
    evidence: dict = {"lesson": lid, "revision": lesson["revision"], "tries": []}
    if "byHand" in lesson:
        # A lesson done on the board (ADR-079): the app's own words, rules of the game only.
        # There is no book to hold them against and no engine question to ask: the positions
        # and the moves asked for must be legal, and what each step says is held against the
        # rules library by src/learn/byHand.test.ts.
        if source["permission"] != "user-authored":
            raise LessonError(f"{lid}: a lesson done on the board is the app's own text; its source must say so")
        if lesson["steps"]:
            raise LessonError(f"{lid}: a lesson done on the board has no steps to read")
        for n, step in enumerate(lesson["byHand"]):
            where = f"{lid} step {n + 1} (by hand)"
            board = chess.Board(step["fen"])
            if not board.is_valid():
                raise LessonError(f"{where}: not a legal position: {step['fen']}")
            asked = step["accept"]
            if asked == "any":
                if not any(board.legal_moves):
                    raise LessonError(f"{where}: no move can be made")
                continue
            if not asked:
                raise LessonError(f"{where}: no move is asked for")
            for uci in asked:
                if chess.Move.from_uci(uci) not in board.legal_moves:
                    raise LessonError(f"{where}: illegal move {uci} in {board.fen()}")
            if step.get("capture"):
                # A position to solve (ADR-080): one unprotected piece to take. The criteria
                # are counted here from the board, and the engine is asked whether the capture
                # is the best move by a clear margin.
                if len(asked) != 1:
                    raise LessonError(f"{where}: a position to solve asks for one move")
                problem = unprotected_capture_problem(board, chess.Move.from_uci(asked[0]))
                if problem:
                    raise LessonError(f"{where}: {problem}")
                if engine is not None:
                    cp = singled_out(board, asked[0], engine, where)
                    evidence["tries"].append({"step": n + 1, "fen": board.fen(), "puzzle": step.get("puzzle"), "moves": [{"uci": asked[0], "verdict": "the capture of an unprotected piece; best by a clear margin", "cp": cp[0], "bestCp": cp[0], "nextCp": cp[1], "depth": CAPTURE_DEPTH}]})
        return evidence
    text = source_text(source)
    read_diagram = DIAGRAM_READERS.get(source["id"], lasker_diagram)
    if source.get("sourceType") == "wikipedia":
        # A pinned revision (ADR-083): its words as a reader sees them, its diagrams from the wikitext.
        raw = text
        text = render_wikitext(raw)
        read_diagram = lambda _text, number: wikipedia_diagram(raw, number)  # noqa: E731
    haystack = squash(text)
    if engine is not None:
        # A cleared engine for every lesson, so its evidence does not depend on which lessons came before.
        engine.protocol.send_line("ucinewgame")  # type: ignore[attr-defined]

    def check_paragraphs(paras: list[str], where: str):
        for i, para in enumerate(paras):
            if squash(para) not in haystack:
                raise LessonError(f"{where} paragraph {i + 1} is not verbatim from {source['id']}: {para[:60]!r}")

    for n, step in enumerate(lesson["steps"]):
        where = f"{lid} step {n + 1} ({step['type']})"
        if step["type"] == "text":
            check_paragraphs(step["paragraphs"], where)
        elif step["type"] == "board":
            check_position(step, text, where, read_diagram)
            check_paragraphs([step["caption"]] if "caption" in step else [], where + " caption")
        elif step["type"] == "try":
            board = check_position(step, text, where, read_diagram)
            check_paragraphs([step["caption"]] if "caption" in step else [], where + " caption")
            check_paragraphs(step.get("before", []), where + " before")
            check_paragraphs(step.get("after", []), where + " after")
            moves = step["moves"]
            if len(moves) % 2 != 1:
                raise LessonError(f"{where}: a try must end on the learner's move")
            for ply, uci in enumerate(moves):
                move = chess.Move.from_uci(uci)
                if move not in board.legal_moves:
                    raise LessonError(f"{where}: illegal move {uci} in {board.fen()}")
                if ply % 2 == 0 and engine is not None:
                    solver = board.turn
                    info = engine.analyse(board, chess.engine.Limit(nodes=ENGINE_NODES), multipv=1)[0]
                    best_wp = win_percent(info["score"], solver)
                    after = board.copy(stack=False)
                    after.push(move)
                    if after.is_checkmate():
                        played_wp = 100.0
                    else:
                        ainfo = engine.analyse(after, chess.engine.Limit(nodes=ENGINE_NODES), multipv=1)[0]
                        played_wp = win_percent(ainfo["score"], solver)
                    ev = {
                        "step": n + 1,
                        "fen": board.fen(),
                        "move": uci,
                        "san": board.san(move),
                        "engineBest": info["pv"][0].uci(),
                        "bestWinPct": round(best_wp, 1),
                        "moveWinPct": round(played_wp, 1),
                    }
                    evidence["tries"].append(ev)
                    if best_wp - played_wp > MAX_LOSS_WP:
                        raise LessonError(f"{where}: engine disagrees with the text's move {uci}: {ev}")
                    ev["alternatives"] = sound_alternatives(board, move, engine, max(best_wp, played_wp))
                board.push(move)
        else:
            raise LessonError(f"{where}: unknown step type")
    for key, label in (("guided", "guided"), ("guidedAgain", "again")):
        for n, step in enumerate(lesson.get(key, [])):
            ev = check_guided(step, f"{lid} {label} {n + 1}", engine)
            if ev:
                evidence["tries"].append({"step": f"{label} {n + 1}", **ev})
    return evidence


def load_all() -> tuple[list[dict], dict[str, dict]]:
    sources = {s["id"]: s for s in json.loads((CONTENT / "sources.json").read_text())["sources"]}
    lessons = [json.loads(p.read_text()) for p in sorted((CONTENT / "lessons").glob("*.json"))]
    return lessons, sources


def main() -> int:
    lessons, sources = load_all()
    engine_path = shutil.which("stockfish")
    if not engine_path:
        print("native Stockfish not found: cannot produce engine evidence", file=sys.stderr)
        return 2
    out = {"engine": None, "limit": {"nodes": ENGINE_NODES}, "maxLossWinPct": MAX_LOSS_WP, "lessons": []}
    with chess.engine.SimpleEngine.popen_uci(engine_path) as engine:
        engine.configure({"Threads": 1, "Hash": 64})
        out["engine"] = engine.id.get("name")
        for lesson in lessons:
            out["lessons"].append(validate_lesson(lesson, sources, engine))
            print(f"ok  {lesson['id']} (rev {lesson['revision']})")
    EVIDENCE_OUT.parent.mkdir(parents=True, exist_ok=True)
    EVIDENCE_OUT.write_text(json.dumps(out, indent=2) + "\n")
    print(f"wrote {EVIDENCE_OUT.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
