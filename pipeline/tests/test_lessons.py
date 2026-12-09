"""Local lessons must be verbatim, match the book's diagrams, and contain only legal moves."""

import copy
import json
import re

import chess
import pytest

from trainer_pipeline.lessons import (
    CONTENT, RAW_TEXTS, LessonError, blue_book_diagram, hoyle_diagram, lasker_diagram, load_all, source_diagram, source_text, squash, validate_lesson,
)

lessons, sources = load_all()
by_id = {l["id"]: l for l in lessons}
needs_texts = pytest.mark.skipif(
    not all((RAW_TEXTS / s["localFile"]).exists() for s in sources.values() if "localFile" in s),
    reason="source texts not downloaded; run python -m trainer_pipeline.fetch_sources",
)


def test_there_is_at_least_one_lesson():
    assert lessons


@needs_texts
@pytest.mark.parametrize("lesson", lessons, ids=lambda l: l["id"])
def test_lesson_is_verbatim_and_legal(lesson):
    validate_lesson(lesson, sources, engine=None)


@needs_texts
def test_a_reworded_paragraph_is_rejected():
    bad = copy.deepcopy(by_id["lasker-double-attack"])
    first_text = next(s for s in bad["steps"] if s["type"] == "text")
    first_text["paragraphs"][0] = first_text["paragraphs"][0].replace("elementary attack", "basic attack")
    with pytest.raises(LessonError, match="not verbatim"):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_a_position_that_differs_from_the_book_diagram_is_rejected():
    bad = copy.deepcopy(by_id["lasker-double-attack"])
    step = next(s for s in bad["steps"] if s["type"] == "try" and "diagram" in s and "diagramFen" not in s)
    step["fen"] = step["fen"].replace("r3k1nr", "r3k2r", 1)
    with pytest.raises(LessonError):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_an_illegal_lesson_move_is_rejected():
    bad = copy.deepcopy(by_id["lasker-double-attack"])
    step = next(s for s in bad["steps"] if s["type"] == "try")
    step["moves"] = ["c3c8"]
    with pytest.raises(LessonError, match="illegal"):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_lasker_ascii_diagram_parser_reads_diagram_15():
    text = source_text(sources["lasker-chess-and-checkers-1918"])
    assert lasker_diagram(text, 15) == "8/4k3/8/5K2/4P3/8/8/8"
    assert squash("a  b\nc") == "abc"


# --- lessons added from the opening chapters, the rules chapter and Capablanca's text ---

CAPABLANCA = [l for l in lessons if l["sourceId"] == "capablanca-chess-fundamentals-1921"]


def _tries(lesson):
    return [s for s in lesson["steps"] if s["type"] == "try"]


def test_lesson_ids_are_unique_and_match_a_concept():
    concepts = {c["id"] for c in json.loads((CONTENT / "concepts.json").read_text())["concepts"]}
    assert len(by_id) == len(lessons)
    for lesson in lessons:
        assert lesson["conceptId"] in concepts, lesson["id"]


@pytest.mark.parametrize("lesson", lessons, ids=lambda l: l["id"])
def test_every_position_is_tied_to_the_source(lesson):
    """A board is either a printed diagram (optionally plus moves from the text) or the
    start position plus moves from the text; nothing is typed in freehand."""
    for n, step in enumerate(lesson["steps"]):
        if step["type"] == "text":
            assert step["paragraphs"], f"{lesson['id']} step {n + 1}"
            continue
        assert "diagram" in step or "fromMoves" in step, f"{lesson['id']} step {n + 1} has a free-standing position"
        if "afterDiagramMoves" in step:
            assert "diagram" in step and "diagramFen" in step


@pytest.mark.parametrize("lesson", lessons, ids=lambda l: l["id"])
def test_a_try_is_played_from_the_side_to_move_and_a_mate_has_one_answer(lesson):
    for n, step in enumerate(lesson["steps"]):
        if step["type"] != "try":
            continue
        board = chess.Board(step["fen"])
        assert step["orientation"] == ("white" if board.turn else "black"), f"{lesson['id']} step {n + 1}"
        for uci in step["moves"][:-1]:
            board.push_uci(uci)
        mates = []
        for move in board.legal_moves:
            board.push(move)
            if board.is_checkmate():
                mates.append(move.uci())
            board.pop()
        if step["moves"][-1] in mates:
            # the learner must not be told a different checkmate "is not the move the text plays"
            assert mates == [step["moves"][-1]], f"{lesson['id']} step {n + 1}: other mates {mates}"


def test_capablanca_lessons_exist_and_use_only_replayed_positions():
    assert CAPABLANCA
    for lesson in CAPABLANCA:
        for step in lesson["steps"]:
            if step["type"] != "text":
                assert "fromMoves" in step and "diagram" not in step


@needs_texts
def test_capablanca_text_has_no_board_to_parse_so_a_diagram_claim_is_rejected():
    text = source_text(sources["capablanca-chess-fundamentals-1921"])
    assert "[Illustration]" in text
    assert not re.search(r"^\s*[1-8] \|.*\|\s*$", text, re.M)
    bad = copy.deepcopy(CAPABLANCA[0])
    step = next(s for s in bad["steps"] if s["type"] != "text")
    step["diagram"] = 1
    with pytest.raises(LessonError, match="DIAGRAM 1 not found"):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_capablanca_reworded_paragraph_and_wrong_replay_are_rejected():
    bad = copy.deepcopy(by_id["capablanca-opening-strategy"])
    first_text = next(s for s in bad["steps"] if s["type"] == "text")
    assert "_develop the pieces quickly_" in first_text["paragraphs"][0]
    first_text["paragraphs"][0] = first_text["paragraphs"][0].replace("_develop the pieces quickly_", "develop the pieces quickly")
    with pytest.raises(LessonError, match="not verbatim"):
        validate_lesson(bad, sources, engine=None)

    bad = copy.deepcopy(by_id["capablanca-control-of-centre"])
    step = next(s for s in bad["steps"] if s["type"] == "try")
    step["fromMoves"] = step["fromMoves"][:-1] + ["Ngf6"]
    with pytest.raises(LessonError, match="fromMoves lead to"):
        validate_lesson(bad, sources, engine=None)


def test_no_lesson_paragraph_carries_e_text_page_markers_or_placeholders():
    for lesson in lessons:
        for step in lesson["steps"]:
            for para in step.get("paragraphs", []) + step.get("before", []) + step.get("after", []):
                # also the Blue Book's footnote brackets and its transcriber's "{PGN 07}" tags, and Hoyle's "{357}" page numbers
                assert not re.search(r"\{\d+\}|\[Illustration\]|DIAGRAM \d|\[Footnote|\{PGN", para), f"{lesson['id']}: {para[:60]!r}"


@needs_texts
def test_a_move_played_from_a_diagram_must_start_from_the_printed_diagram():
    bad = copy.deepcopy(by_id["lasker-attack-and-defense"])
    step = next(s for s in bad["steps"] if s["type"] == "try" and "afterDiagramMoves" in s)
    # move the black bishop in the claimed starting diagram: no longer the book's Diagram 5
    step["diagramFen"] = step["diagramFen"].replace("3b1n1p", "2b2n1p", 1)
    with pytest.raises(LessonError):
        validate_lesson(bad, sources, engine=None)


def test_moves_as_good_as_the_text_move_are_recorded_and_a_mate_only_equals_a_mate():
    """The app asks for the text's move; an equally good move must never be recorded as a miss."""
    import shutil

    import chess.engine

    from trainer_pipeline.lessons import ENGINE_NODES, sound_alternatives
    from trainer_pipeline.puzzles import win_percent

    path = shutil.which("stockfish")
    if not path:
        pytest.skip("native Stockfish not found")
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        engine.configure({"Threads": 1, "Hash": 64})
        # After 1.e4 e5 2.Nf3 a text plays 2...Nc6. 2...Nf6 is as good; 2...f6 is not.
        board = chess.Board()
        for san in ["e4", "e5", "Nf3"]:
            board.push_san(san)
        best = win_percent(engine.analyse(board, chess.engine.Limit(nodes=ENGINE_NODES), multipv=1)[0]["score"], board.turn)
        ucis = [a["uci"] for a in sound_alternatives(board, board.parse_san("Nc6"), engine, best)]
        assert "g8f6" in ucis
        assert "f7f6" not in ucis
        assert "b8c6" not in ucis  # the text's own move is not its own alternative
        # Two rooks can each mate on the back rank: the other mate is the only equal.
        two = chess.Board("6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1")
        assert [a["uci"] for a in sound_alternatives(two, chess.Move.from_uci("a1a8"), engine, 100.0)] == ["e1e8"]
        one = chess.Board("6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1")
        assert sound_alternatives(one, chess.Move.from_uci("e1e8"), engine, 100.0) == []


# --- lessons from Chess Strategy (1915): boards captioned "Diag. N", often inside a sentence ---

STRATEGY = [l for l in lessons if l["sourceId"] == "lasker-chess-strategy-1915"]


@needs_texts
def test_the_1915_diagrams_are_read_and_the_1918_captions_still_are():
    text = source_text(sources["lasker-chess-strategy-1915"])
    assert lasker_diagram(text, 79) == "2rk4/8/2PK4/8/8/8/2R5/8"
    # captioned "Diagram 19." in full
    assert lasker_diagram(text, 19) == "rnbqkbnr/ppp2ppp/8/3p4/3pP3/2P5/PP3PPP/RNBQKBNR"
    old = source_text(sources["lasker-chess-and-checkers-1918"])
    # captioned "DIAGRAM  58." with two spaces
    assert lasker_diagram(old, 58) == "3r2k1/p4pqp/1p4p1/2p1R3/8/P3Q3/1PP1KPPP/8"
    assert lasker_diagram(old, 15) == "8/4k3/8/5K2/4P3/8/8/8"


@needs_texts
def test_strategy_lessons_exist_and_a_board_that_differs_from_the_diagram_is_rejected():
    assert STRATEGY
    bad = copy.deepcopy(by_id["lasker-rook-endings"])
    step = next(s for s in bad["steps"] if s["type"] == "try" and s.get("diagram") == 79)
    step["fen"] = step["fen"].replace("2rk4", "1r1k4", 1)
    with pytest.raises(LessonError, match="source diagram 79"):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_a_sentence_is_never_joined_across_a_diagram():
    """In the 1915 e-text a board often stands inside a sentence. Its two halves are two runs of
    the source; put together they are not, and the gate says so."""
    bad = copy.deepcopy(by_id["lasker-mobility"])
    step = next(s for s in bad["steps"] if s["type"] == "text" and any(p.startswith("In Diagram 13") for p in s["paragraphs"]))
    i = next(i for i, p in enumerate(step["paragraphs"]) if p.startswith("In Diagram 13"))
    step["paragraphs"][i:i + 2] = [step["paragraphs"][i] + " " + step["paragraphs"][i + 1]]
    with pytest.raises(LessonError, match="not verbatim"):
        validate_lesson(bad, sources, engine=None)


# --- The Blue Book of Chess (1910) and Hoyle's Games Modernized (1909): two more ways of drawing a board ---

BLUE_BOOK = "blue-book-of-chess-1910"
HOYLE = "hoyles-games-modernized-1909"


@needs_texts
def test_the_blue_book_boards_are_read_and_only_those_of_chapter_one():
    text = source_text(sources[BLUE_BOOK])
    assert blue_book_diagram(text, 1) == chess.STARTING_BOARD_FEN
    # N for the Knight, * for Black
    assert blue_book_diagram(text, 8) == "4rk1r/1pb1q1pp/p1n5/8/4b3/1BQ5/PPP3PP/R1B1K2R"
    # printed inside a footnote, its last line "WHITE.]"
    assert blue_book_diagram(text, 10) == "7Q/4qpR1/3pn3/4k3/4rp1K/8/8/8"
    # captioned "No. 11" without the stop
    assert blue_book_diagram(text, 11) == "kq6/p7/1p6/1K6/2Q5/8/8/8"
    assert blue_book_diagram(text, 12) == "r1r3k1/p5pp/8/6N1/8/7P/1q5P/3Q3K"
    # The endings and the problems start again at No. 1: the same caption stands three times in
    # the e-text, and a number is taken from Chapter I or not at all.
    assert len(re.findall(r"^[ \t]*No\. +8\.[ \t]*$", text, re.M)) == 3
    assert len(re.findall(r"^[ \t]*No\. +14\.[ \t]*$", text, re.M)) == 1
    with pytest.raises(LessonError, match="DIAGRAM 14 not found"):
        blue_book_diagram(text, 14)
    # A board with figures on it (how the Rook moves) is not a position.
    with pytest.raises(LessonError, match="unknown cell"):
        blue_book_diagram(text, 4)
    with pytest.raises(LessonError):
        blue_book_diagram(text, 5)


@needs_texts
def test_the_hoyle_boards_are_read_and_only_those_of_the_chess_article():
    text = source_text(sources[HOYLE])
    assert hoyle_diagram(text, 1) == chess.STARTING_BOARD_FEN
    assert hoyle_diagram(text, 7) == "r2nk2r/pppbqp2/1b3npp/4p3/4P3/2P1BNN1/PPB1QPPP/R4RK1"
    assert hoyle_diagram(text, 8) == "3r4/1pp2p1k/1pn2npp/4pN2/2q1P3/P1P1Q1NP/1P3PP1/5RK1"
    # "FIG. 8." also captions a draughts board later in the book.
    assert len(re.findall(r"^[ \t]*FIG\. +8\.", text, re.M)) == 2
    # The chess article ends at Fig. 20; a figure of another game is never read.
    with pytest.raises(LessonError, match="DIAGRAM 21 not found"):
        hoyle_diagram(text, 21)
    # Fig. 2 (the Knight's move) carries letters that are not men.
    with pytest.raises(LessonError):
        hoyle_diagram(text, 2)


@needs_texts
def test_each_book_is_read_in_its_own_way_and_the_three_earlier_books_as_before():
    blue = source_text(sources[BLUE_BOOK])
    hoyle = source_text(sources[HOYLE])
    assert source_diagram(BLUE_BOOK, blue, 8) == blue_book_diagram(blue, 8)
    assert source_diagram(HOYLE, hoyle, 8) == hoyle_diagram(hoyle, 8)
    for sid, number, want in [
        ("lasker-chess-and-checkers-1918", 15, "8/4k3/8/5K2/4P3/8/8/8"),
        ("lasker-chess-strategy-1915", 79, "2rk4/8/2PK4/8/8/8/2R5/8"),
    ]:
        assert source_diagram(sid, source_text(sources[sid]), number) == want
    # One book's reader does not read another book's boards.
    with pytest.raises(LessonError):
        lasker_diagram(blue, 8)
    with pytest.raises(LessonError):
        lasker_diagram(hoyle, 8)
    with pytest.raises(LessonError):
        blue_book_diagram(hoyle, 8)
    with pytest.raises(LessonError):
        hoyle_diagram(blue, 8)


@needs_texts
def test_a_blue_book_board_that_differs_from_the_diagram_is_rejected_and_the_right_one_accepted():
    lesson = by_id["bluebook-discovered-check"]
    validate_lesson(lesson, sources, engine=None)
    bad = copy.deepcopy(lesson)
    step = next(s for s in bad["steps"] if s["type"] == "try" and s.get("diagram") == 10)
    # the white Rook one square to the left: no longer the book's No. 10
    step["fen"] = step["fen"].replace("4qpR1", "4qRp1", 1)
    with pytest.raises(LessonError, match="source diagram 10"):
        validate_lesson(bad, sources, engine=None)
    # a board claimed for a number that Chapter I does not have
    bad = copy.deepcopy(lesson)
    next(s for s in bad["steps"] if s["type"] == "board")["diagram"] = 14
    with pytest.raises(LessonError, match="DIAGRAM 14 not found"):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_a_hoyle_board_that_differs_from_the_figure_is_rejected_and_the_misprinted_game_is_not_replayed():
    lesson = by_id["hoyle-defence"]
    validate_lesson(lesson, sources, engine=None)
    bad = copy.deepcopy(lesson)
    step = next(s for s in bad["steps"] if s["type"] == "board" and s.get("diagram") == 8)
    # the Knight on g5 instead of f5: no longer the book's Fig. 8
    step["fen"] = step["fen"].replace("4pN2", "4p1N1", 1)
    with pytest.raises(LessonError, match="source diagram 8"):
        validate_lesson(bad, sources, engine=None)
    # The e-text prints White's fifth move as "B to Q 3", where his own Pawn stands: the game cannot be
    # replayed from the first move as printed, and no position of the lesson claims to be.
    text = source_text(sources[HOYLE])
    assert re.search(r"^ +4\. P to Q 3 +4\. P to Q 3\n +5\. B to Q 3 +5\. B to Kt 3$", text, re.M)
    board = chess.Board()
    for san in ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "d6"]:
        board.push_san(san)
    with pytest.raises(ValueError):
        board.push_san("Bd3")
    assert all("fromMoves" not in s for s in lesson["steps"])
    # A position played on from Fig. 7 must start from the printed Fig. 7: with that Bishop put on
    # Q 3 the board is not the book's, and the gate refuses it.
    bad = copy.deepcopy(lesson)
    step = next(s for s in bad["steps"] if s["type"] == "try" and s.get("diagram") == 7)
    step["diagramFen"] = step["diagramFen"].replace("2P1BNN1", "2PB1NN1", 1)
    with pytest.raises(ValueError):
        validate_lesson(bad, sources, engine=None)


@needs_texts
def test_a_passage_the_engine_does_not_bear_out_is_not_in_a_lesson():
    """Sentences left out of the new lessons on the engine's evidence (each named in its spec) stay out."""
    def words(lesson_id):
        return squash(" ".join(p for s in by_id[lesson_id]["steps"] for k in ("paragraphs", "before", "after") for p in s.get(k, [])))

    left_out = {
        "bluebook-discovered-check": ["checkmated in two more moves", "obliged to interpose his Q."],
        "bluebook-queen-shut-in": ["Your last move is very subtle", "Very well played on both sides", "you might have taken the K. Rook's Pawn with your Queen"],
        "bluebook-move-before-taking": ["gaining a striking advantage"],
        "hoyle-defence": ["That is the utmost he can hope", "31. K to R 2"],
    }
    for lesson_id, phrases in left_out.items():
        text = squash(source_text(sources[by_id[lesson_id]["sourceId"]]))
        for phrase in phrases:
            assert squash(phrase) in text, phrase  # the book does say it
            assert squash(phrase) not in words(lesson_id), f"{lesson_id}: {phrase}"


def test_a_lesson_done_on_the_board_is_the_apps_own_text_and_its_moves_are_legal():
    """ADR-079: the rules of the game learned by making the move. No book to compare with;
    the positions and the moves asked for must be legal, and the source must say whose words they are."""
    hand = [l for l in lessons if "byHand" in l and l["sourceId"] == "chess-trainer-rules"]
    assert sorted(l["id"] for l in hand) == ["rules-check-mate-castling", "rules-king-rook-bishop-queen", "rules-knight-pawn"]
    for lesson in hand:
        assert sources[lesson["sourceId"]]["permission"] == "user-authored"
        assert validate_lesson(lesson, sources, engine=None)["tries"] == []
    first = hand[0]
    bad = copy.deepcopy(first)
    bad["byHand"][0]["accept"] = ["e1e5"]
    with pytest.raises(LessonError, match="illegal move"):
        validate_lesson(bad, sources, engine=None)
    bad = copy.deepcopy(first)
    bad["byHand"][0]["fen"] = "8/8/8/8/3K4/8/8/8 w - - 0 1"
    with pytest.raises(LessonError, match="not a legal position"):
        validate_lesson(bad, sources, engine=None)
    bad = copy.deepcopy(first)
    bad["sourceId"] = "lasker-chess-and-checkers-1918"
    with pytest.raises(LessonError, match="app's own text"):
        validate_lesson(bad, sources, engine=None)


def test_the_criteria_for_a_position_with_one_unprotected_piece_to_take():
    """ADR-080: the criteria are counted from the board, and each one can fail on its own."""
    import chess

    from trainer_pipeline.lessons import unprotected_capture_problem as problem

    ok = chess.Board("r5k1/pp3p1p/2p1pn2/2P2p2/3b4/P3BPP1/1P5P/3B1K1R w - - 1 25")
    assert problem(ok, chess.Move.from_uci("e3d4")) is None
    # A capture that is taken back.
    two = chess.Board("2b2rk1/1p2n1pp/5p2/4p3/2P1P3/3B4/rBP3PP/R4RK1 b - - 1 19")
    assert problem(two, chess.Move.from_uci("a2b2")) is None
    assert "takes back" in problem(two, chess.Move.from_uci("a2a1"))
    # A pawn is not a piece; a quiet move is not a capture.
    assert "not a plain capture" in problem(ok, chess.Move.from_uci("h1g1"))
    assert "pawn" in problem(chess.Board("6k1/5ppp/8/3n4/8/1p6/8/1R4K1 w - - 0 1"), chess.Move.from_uci("b1b3"))
    # Something loud afterwards: the other side takes a piece in reply.
    loud = chess.Board("3r3k/1p2q1pp/p7/4pb2/2rN4/7P/PP1Q1PP1/4RRK1 w - - 0 23")
    assert "takes a piece" in problem(loud, chess.Move.from_uci("d4f5"))
    # Material not level before.
    assert "not level" in problem(chess.Board("6k1/5ppp/8/1b6/8/8/5PPP/RR2B1K1 w - - 0 1"), chess.Move.from_uci("b1b5"))


def test_every_position_to_solve_in_a_lesson_holds_to_the_criteria():
    import chess

    from trainer_pipeline.lessons import unprotected_capture_problem as problem

    found = 0
    for lesson in lessons:
        for step in lesson.get("byHand", []):
            if not step.get("capture"):
                continue
            found += 1
            assert problem(chess.Board(step["fen"]), chess.Move.from_uci(step["accept"][0])) is None, (lesson["id"], step["fen"])
    assert found == 6


def test_wikitext_render():
    from trainer_pipeline.lessons import render_wikitext
    raw = (
        "{{Short description|x}}\n{{Chess diagram small\n|tright\n|A title\n" + "|  " * 64 + "\n|The [[Pawn (chess)|pawn]] forks.\n}}\n"
        "In [[chess]], a '''fork''' is a [[Chess tactic|tactic]] in which a piece {{chessgloss|attacks}} pieces.<ref>{{cite web|x=y}}</ref> "
        "It is {{chessgloss|forcing move|forcing}}.<ref name=\"a\"/>"
    )
    text = render_wikitext(raw)
    assert "A title" in text and "The pawn forks." in text
    assert "In chess, a fork is a tactic in which a piece attacks pieces. It is forcing." in text
    assert "cite" not in text and "Short description" not in text


def test_wikipedia_diagram():
    from trainer_pipeline.lessons import wikipedia_diagram
    rows = [
        "|rd|  |  |  |  |  |  |  ",
        "|  |  |  |kd|  |  |  |  ",
        "|  |nl|  |  |  |  |  |  ",
        "|  |  |  |  |  |  |  |  ",
        "|  |  |  |  |  |  |pd|  ",
        "|  |  |  |  |  |rl|  |rl",
        "|  |  |  |  |  |  |  |  ",
        "|  |  |kl|  |  |  |  |  ",
    ]
    raw = "x\n{{Chess diagram\n|floatright\n|\n" + "\n".join(rows) + "\n|The white knight forks Black's king and rook. Black's [[Pawn (chess)|pawn]] forks the white rooks.\n}}\n"
    assert wikipedia_diagram(raw, 1) == "r7/3k4/1N6/8/6p1/5R1R/8/2K5"
    with pytest.raises(LessonError, match="not found"):
        wikipedia_diagram(raw, 2)
