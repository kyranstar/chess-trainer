from trainer_pipeline.lesson_builder import Source, after, ucis, write

s = Source("lasker-chess-strategy-1915")
d6 = s.diagram(6, "b")
d11 = s.diagram(11, "w")
knight_takes = after(d6, ["Nxe4"])
bishop_takes = after(d6, ["Bxe4"])
knight_on_c7 = after(d11, ["Nxc7"])
FAILS = "fails on account of R X B;"

write({
    "id": "lasker-defender-removed",
    "conceptId": "tactics.remove-defender",
    "sourceId": s.meta["id"],
    "title": "When a defending piece is exchanged or chased away",
    "locator": "Part I, Chapter II “Hints for Beginners: Elementary Combinations”, Diagrams 6 and 11",
    "revision": 1,
    "estMinutes": 6,
    "notationNote": "This 1915 translation uses descriptive notation. Files are named after the piece that starts on them and each side counts ranks from its own back rank, so P-K4 is e4 for White and e5 for Black. Kt is the knight, x is a capture, ch is check.",
    "steps": [
        # The e-text prints Diagrams 6 and 7 inside the sentences that follow, so those sentences
        # are quoted in the parts printed on either side of each board; nothing is joined.
        {"type": "board", "fen": d6, "diagram": 6, "orientation": "white"},
        # The book's own summary of the counting it has just shown comes first ("the mathematical
        # process just shown"); the rest of that paragraph is about Diagram 5 and is not quoted.
        {"type": "text", "paragraphs": [
            s.para("Therefore: in any combination which includes a number of", end="the latter must never be forgotten."),
            s.para("Chess would be an easy game if all combinations could be tested"),
            s.para("is, upset by one of the pieces involved being exchanged", end="exchanged or sacrificed."),
        ]},
        {"type": "try", "fen": knight_takes, "diagram": 6, "diagramFen": d6, "afterDiagramMoves": ["Nxe4"], "orientation": "white",
         "moves": ucis(knight_takes, ["Rxc6", "Rxc6", "Rxe4"]),
         "before": [s.para("is, upset by one of the pieces involved being exchanged", begin="An example of this is found in Diagram 6;")],
         "after": [s.para(FAILS, end="wins two pieces for his Rook.")]},
        # The sentence is split after its first clause so that the move is asked before it is named.
        {"type": "try", "fen": bishop_takes, "diagram": 6, "diagramFen": d6, "afterDiagramMoves": ["Bxe4"], "orientation": "white",
         "moves": ucis(bishop_takes, ["Rxf6", "Bxf3", "Rxf3"]),
         "before": [s.para(FAILS, begin="Neither can the Bishop capture on K5", end="capture on K5")],
         "after": [s.para(FAILS, begin="because of R X Kt.")]},
        {"type": "board", "fen": d11, "diagram": 11, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("Here, too, there is a flaw in the simple calculation")]},
        {"type": "try", "fen": knight_on_c7, "diagram": 11, "diagramFen": d11, "afterDiagramMoves": ["Nxc7"], "orientation": "black",
         "moves": ucis(knight_on_c7, ["g5", "Bd6", "Kc6", "Ne8", "Bf7"]),
         "before": [s.para("It can be easily perceived that the Bishop cannot capture")],
         "after": [s.para("1. P-Kt4; 2. B-Q6, K-B3; 3. Kt-K8, B-B2;")]},
    ],
})
