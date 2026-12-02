from trainer_pipeline.lesson_builder import Source, after, ucis, write

s = Source("blue-book-of-chess-1910")
# Chapter I numbers its own diagrams; the endings and the problems start again at No. 1, and the
# gate reads Chapter I only. No. 10 stands inside a footnote; the words on No. 12 are printed above
# its board, not under it.
d8 = s.diagram(8, "w", "K")  # "having moved neither King nor Rook": White may castle on the King's side
d10 = s.diagram(10, "w")
d12 = s.diagram(12, "w")
to_double_check = ["Qd5+", "Kh8", "Nf7+", "Kg8", "Nh6+"]
king_in_corner = after(d12, to_double_check + ["Kh8"])
CHECKS = "When he can do none of these three things"
D8 = "In this situation the white King is threatened"
D10 = "By inspecting the diagram it will be seen"
D12 = "This is a familiar example of _smothered mate_"

write({
    "id": "bluebook-discovered-check",
    "conceptId": "tactics.discovered-attack",
    "sourceId": s.meta["id"],
    "title": "Discovered check and double check",
    "locator": "Chapter I, “Technical Terms in Use among Chess-Players” (Check and Checkmate) and “Illustrations of Technical Terms”, Diagrams No. 8, No. 10 and No. 12",
    "revision": 1,
    "estMinutes": 6,
    "notationNote": "This book of 1910 writes its moves in words and names each square from the side of the player who moves: “Queen to her 5th square” is Qd5 for White, and “K. B’s 7th” is f7 for White and f2 for Black. Kt. is the knight.",
    "steps": [
        # Of the paragraph on the four kinds of check only the first three are quoted; it goes on
        # to perpetual check, which is another subject, and points to diagrams that are not shown.
        {"type": "text", "paragraphs": [
            s.para("_Check and Checkmate._--The King is said"),
            s.para(CHECKS, begin="When the King is directly attacked by the Piece played", end="by the Piece moved and the one discovered."),
        ]},
        {"type": "board", "fen": d8, "diagram": 8, "orientation": "white"},
        # Left out: the end of this sentence ("and is consequently obliged to interpose his Q. at
        # K. B's second, or K. B's third square, in either case being checkmated in two more
        # moves"). Stockfish bears out the castling (its first choice, about +12) and that the King
        # has no square, but not the rest: Black may also interpose a Bishop (at f5, f4 or f3; mate
        # in eight), and after Qf6 there is no mate in two more moves (Rxf6+ Ke7 runs on).
        {"type": "try", "fen": d8, "diagram": 8, "orientation": "white", "moves": ucis(d8, ["O-O"]),
         "before": [s.para(D8, end="the loss of the game to White.")],
         "after": [s.para(D8, begin="Not being at the moment in check", end="without going into check")]},
        {"type": "board", "fen": d10, "diagram": 10, "orientation": "white"},
        {"type": "try", "fen": d10, "diagram": 10, "orientation": "white", "moves": ucis(d10, ["Rg5#"]),
         "before": [
             s.para("[Footnote A: We append a diagram here", begin="We append a diagram here"),
             s.para(D10, end="in check of the Black Queen."),
         ],
         "after": [s.para(D10, begin="By the simple move of the White Rook")]},
        # The paragraph on Diagram No. 12 is asked in two parts, each before the words that name
        # its moves: up to the double check, then the Queen's sacrifice and the mate.
        {"type": "board", "fen": d12, "diagram": 12, "orientation": "white"},
        {"type": "try", "fen": d12, "diagram": 12, "orientation": "white", "moves": ucis(d12, to_double_check),
         "before": [s.para(D12, end="no other Piece than the Knight.")],
         "after": [s.para(D12, begin="White first move is,", end="checking with both Q. and Knight;")]},
        {"type": "try", "fen": king_in_corner, "diagram": 12, "diagramFen": d12, "afterDiagramMoves": to_double_check + ["Kh8"], "orientation": "white",
         "moves": ucis(king_in_corner, ["Qg8+", "Rxg8", "Nf7#"]),
         "before": [s.para(D12, begin="as before, the King must go to Rook's sq.;", end="and now follows a beautiful move--")],
         "after": [s.para(D12, begin="White plays his Queen down to K. Kt's 8th")]},
    ],
})
