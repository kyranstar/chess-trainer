import chess

from trainer_pipeline.lesson_builder import Source, after, from_start, ucis, write

s = Source("hoyles-games-modernized-1909")
# The chess article's teaching game (a Giuoco Piano "explained by the professor over the board").
# Its two printed boards are the anchors: Fig. 7 after Black's 15th move, Fig. 8 after White's 28th.
# Nothing is replayed from the first move for the lesson, because the e-text prints White's fifth
# move as "B to Q 3", which cannot be played (the Queen's Pawn stands on Q 3 since move 4). Fig. 7
# shows that Bishop on K 3; the checks below prove that reading and the moves in between.
fig7 = s.diagram(7, "w", "kq")  # Black has not moved his King or a Rook; the note to move 16 says he may still castle
fig8 = s.diagram(8, "b")
to_fig7 = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "d6", "Be3", "Bb6", "Nbd2", "Nf6", "c3", "Bd7", "Bb3", "Qe7", "Qe2", "h6",
           "Nf1", "Be6", "Ba4", "Bd7", "Ng3", "g6", "Bc2", "d5", "O-O", "dxe4", "dxe4", "Nd8"]
to_move_21 = ["Rad1", "Kf8", "Qd2", "Kg7", "h3", "Nc6", "Nh4", "Rad8", "Bxb6", "axb6"]
to_fig8 = ["Qe2", "Be6", "Rxd8", "Rxd8", "Bb3", "Kh7", "Bxe6", "Qxe6", "a3", "Qd6", "Qf3", "Qe6", "Qe3", "Qc4", "Nhf5"]
assert chess.Board(from_start(to_fig7)).board_fen() == chess.Board(fig7).board_fen(), "the game with 5. B to K 3 does not reach Fig. 7"
assert chess.Board(from_start(to_fig7)).castling_rights == chess.Board(fig7).castling_rights
assert chess.Board(after(fig7, to_move_21 + to_fig8)).board_fen() == chess.Board(fig8).board_fen(), "moves 16 to 28 do not lead from Fig. 7 to Fig. 8"
queen_attacked = after(fig7, to_move_21)
knight_taken = after(fig8, ["gxf5", "Nxf5"])


def fig8_para(k: int, *, end: str | None = None) -> str:
    """Paragraph k after the caption of Fig. 8, counted from the note that begins "(The position
    being highly instructive": the row "28. P takes Kt" stands twice (in that note's variation and
    in the game), so these paragraphs are addressed by position, not by their opening words."""
    hits = [i for i, p in enumerate(s._paras) if p.strip().startswith("(The position being highly instructive")]
    if len(hits) != 1:
        raise ValueError("the note on Fig. 8 was not found exactly once")
    out = s._join(s._paras[hits[0] + k])
    return out[: out.index(end) + len(end)] if end else out


write({
    "id": "hoyle-defence",
    "conceptId": "defense.basics",
    "sourceId": s.meta["id"],
    "title": "Defending: a threatened Queen, and the one move that saves the game",
    "locator": "“Chess”, The Giuoco Piano (the game explained move by move), move 21 and moves 28 to 31, Figs. 7 and 8",
    "revision": 1,
    "estMinutes": 5,
    "notationNote": "This book of 1909 writes its moves in words and names each square from the side of the player who moves: “Q to K 2” is Qe2 for White, and “Kt to K sq.” is Ne8 for Black. Kt is the knight, “takes” a capture, “ch.” check; R P is the Rook’s Pawn.",
    "steps": [
        {"type": "text", "paragraphs": [s.para("The game is presented to the reader just as if")]},
        # White's 21st move, from Fig. 7 and the ten moves that follow it. Black's threat is real
        # (Stockfish: 21. ... B takes P wins a Pawn, about +2.9, if White leaves the Queen where she
        # is). Q to K 2 and Q to B sq. are level as its first choice (which of the two it names
        # depends on how long it looks); Q to K sq. passes the same test, and so does B to Q 3,
        # which shields the Queen instead of moving her, so "obliged to move his Queen" is a little
        # stronger than the engine's view. All three are recorded as the text move's equals.
        {"type": "try", "fen": queen_attacked, "diagram": 7, "diagramFen": fig7, "afterDiagramMoves": to_move_21, "orientation": "white",
         "moves": ucis(queen_attacked, ["Qe2"]),
         "after": [s.para("21. Q to K 2"), s.para("White has now lost the attack")]},
        # Not quoted: the notes to moves 25 and 26 (that 25. ... Q to Q 2 was better "as White's
        # next move will show": Stockfish thinks 26. Q to B 3 a mistake, about -1.3) and the query
        # on 27. ... Q to B 5, which it does not fault. None of them is about the defence.
        {"type": "board", "fen": fig8, "diagram": 8, "orientation": "white"},
        {"type": "text", "paragraphs": [fig8_para(0), fig8_para(1), fig8_para(2), fig8_para(3), fig8_para(4)]},
        # 29. ... Kt to K sq. is the only move that holds (Stockfish: 0.00; every other move loses).
        # The note that 28. ... Kt to Kt sq. was better (Stockfish agrees, by a little: about +0.3
        # against 0.00) is put after the question, in the book's order: above the board it would
        # point at the very square that loses one move later.
        {"type": "try", "fen": knight_taken, "diagram": 8, "diagramFen": fig8, "afterDiagramMoves": ["gxf5", "Nxf5"], "orientation": "black",
         "moves": ucis(knight_taken, ["Ne8"]),
         "before": [fig8_para(5)],
         # Left out: Black's 31st move "K to R 2" and the last sentence, "That is the utmost he
         # can hope, being a piece minus." Stockfish holds the draw with 31. ... K to B sq. (0.00)
         # and gives White the better game after 31. ... K to R 2 (about +0.6 to +1.1, depending on
         # how long it looks), so the row is quoted to White's check and the note to the words
         # "Perpetual check."
         "after": [
             fig8_para(6),
             fig8_para(7),
             fig8_para(8),
             fig8_para(9, end="31. Q to Kt 5: ch."),
             fig8_para(10, end='"Perpetual check."'),
         ]},
    ],
})
