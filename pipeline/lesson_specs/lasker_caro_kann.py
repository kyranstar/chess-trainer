from trainer_pipeline.lesson_builder import Source, from_start, ucis, write

s = Source("lasker-chess-strategy-1915")
caro = ["e4", "c6", "d4", "d5"]
s.diagram(28, "w", "KQkq")  # Diagram 28 is the position after these four moves; the gate compares the two
bishop_out = caro + ["e5", "Bf5"]
exchanged = bishop_out + ["Bd3", "Bxd3", "Qxd3", "e6"]
knight_e2 = exchanged + ["Ne2"]
retreat = bishop_out + ["Bd3", "Bg6"]
RETREAT = "Not B-Kt3, because White could play P-K6!"


def caro_row(first_line: str) -> str:
    """A move row of the Caro-Kann passage, found between its first and its last paragraph."""
    lo = next(i for i, p in enumerate(s._paras) if p.strip().startswith("We will now leave the French defence"))
    hi = next(i for i, p in enumerate(s._paras) if p.strip().startswith("On the whole we can conclude that in the Caro-Kann"))
    hits = [p for p in s._paras[lo:hi] if s._join(p).startswith(first_line)]
    if len(hits) != 1:
        raise ValueError(f"{len(hits)} rows start with {first_line!r} in the Caro-Kann passage")
    return s._join(hits[0])


write({
    "id": "lasker-caro-kann",
    "conceptId": "opening.caro-kann-white",
    "sourceId": s.meta["id"],
    "title": "The Caro-Kann Defence: White plays 3. e5",
    "locator": "Part I, Chapter IV “The Opening”, A (1. P-K4): the Caro-Kann Defence, Diagram 28",
    "revision": 1,
    "estMinutes": 4,
    "notationNote": "This 1915 translation uses descriptive notation. Files are named after the piece that starts on them and each side counts ranks from its own back rank, so P-K4 is e4 for White and e5 for Black, and B-B4 is Bc4 or Bf4 for White and Bc5 or Bf5 for Black. Kt is the knight, x is a capture, ch is check.",
    "steps": [
        {"type": "board", "fen": from_start(caro), "diagram": 28, "fromMoves": caro, "orientation": "white"},
        # The e-text prints Diagram 28 inside this sentence, so it is quoted in its two parts, as
        # printed on either side of the board; nothing is joined.
        {"type": "text", "paragraphs": [
            s.para("As early as the third move, White has to take an important"),
            s.para("the K or Q file for a long time to come, or should he proceed"),
        ]},
        {"type": "text", "paragraphs": [s.para("We will now leave the French defence and turn our attention")]},
        {"type": "board", "fen": from_start(bishop_out), "fromMoves": bishop_out, "orientation": "white"},
        {"type": "text", "paragraphs": [caro_row("3. P-K5")]},
        # The sentence is split after its first words so that the move is asked before it is named.
        {"type": "try", "fen": from_start(retreat), "fromMoves": retreat, "orientation": "white",
         "moves": ucis(from_start(retreat), ["e6"]),
         "before": [s.para(RETREAT, end="Not B-Kt3,")],
         "after": [s.para(RETREAT, begin="because White could play P-K6!")]},
        {"type": "text", "paragraphs": [
            caro_row("5. QxB"),
            s.para("Through this the move P-KB4, which fits into this pawn formation"),
        ]},
        {"type": "board", "fen": from_start(knight_e2), "fromMoves": knight_e2, "orientation": "white"},
        # Left out: the two paragraphs on Niemzowitsch's 6. ... Q-Kt3 and 7. ... Q-R3, which end
        # "after 8. Kt-B4, QxQ; 9. KtxQ, White is so much ahead with his development that Black's
        # chance of equalising the game would seem questionable". Stockfish calls that position
        # level, so the passage is not shown; nor is the remark on 6. Kt-KR3 that depends on it,
        # nor the paragraph on 3. Kt-QB3, which is another opening line.
        {"type": "text", "paragraphs": [
            s.para("While White’s development is easy and natural, Black has"),
            s.para("On the whole we can conclude that in the Caro-Kann defence White"),
        ]},
    ],
})
