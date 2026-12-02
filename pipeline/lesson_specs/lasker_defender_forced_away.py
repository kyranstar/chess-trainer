from trainer_pipeline.lesson_builder import Source, after, ucis, write

s = Source("lasker-chess-strategy-1915")
d7 = s.diagram(7, "b")
d8 = s.diagram(8, "w")
pawn_taken = after(d7, ["Nxc4"])
SECOND = "A second important case, in which our simple calculation is of no"

write({
    "id": "lasker-defender-forced-away",
    "conceptId": "tactics.deflection",
    "sourceId": s.meta["id"],
    "title": "When a defending piece is forced away by a threat",
    "locator": "Part I, Chapter II “Hints for Beginners: Elementary Combinations”, Diagrams 7 and 8",
    "revision": 1,
    "estMinutes": 5,
    "notationNote": "This 1915 translation uses descriptive notation. Files are named after the piece that starts on them and each side counts ranks from its own back rank, so P-K4 is e4 for White and e5 for Black. Kt is the knight, x is a capture, ch is check.",
    "steps": [
        {"type": "board", "fen": d7, "diagram": 7, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(SECOND, end="the capture of the unit it defends.")]},
        # The sentence is split after its first clause so that the move is asked before it is named.
        {"type": "try", "fen": pawn_taken, "diagram": 7, "diagramFen": d7, "afterDiagramMoves": ["Nxc4"], "orientation": "white",
         "moves": ucis(pawn_taken, ["d6"]),
         "before": [s.para(SECOND, begin="In Diagram 7, for instance, Black may not play KtxP,", end="Black may not play KtxP,")],
         "after": [s.para(SECOND, begin="because White, by playing P-Q6,", end="and the Knight would be lost.")]},
        # The e-text prints Diagram 8 inside the next sentence, so it is quoted in the two parts
        # printed on either side of the board; nothing is joined.
        {"type": "board", "fen": d8, "diagram": 8, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para(SECOND, begin="A further example of the same type is given in Diagram 8."),
            s.para("infrequently in practical play, keeps the Black Queen tied"),
        ]},
        {"type": "try", "fen": d8, "diagram": 8, "orientation": "white",
         "moves": ucis(d8, ["Nxc8", "Nxc8", "Rxc8", "Qxc8", "Nf7+", "Kg8", "Nh6+", "Kh8", "Qg8+", "Rxg8", "Nf7#"]),
         "before": [s.para("White wins as follows:")],
         "after": [s.para("1. KtxB, KtxKt; 2. RxKt, QxR; 3. Kt-B7ch, K-Kt1;")]},
    ],
})
