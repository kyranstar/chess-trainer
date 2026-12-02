from trainer_pipeline.lesson_builder import Source, after, ucis, write

s = Source("lasker-chess-strategy-1915")
d78 = s.diagram(78, "w")
d79 = s.diagram(79, "b")
d80 = s.diagram(80, "w")
d81 = s.diagram(81, "b")
tied = ["Rc2", "Rd7", "Ra2", "Ra7"]
D78 = "which the greater mobility is the deciding factor."
D79 = "When there is only one pawn left in endings of R against R"
D80 = "In Diagram 80 White can still draw"

write({
    "id": "lasker-rook-endings",
    "conceptId": "endgame.rook-basics",
    "sourceId": s.meta["id"],
    "title": "Rook against Rook: the more mobile Rook; a Rook against pawns",
    "locator": "Part I, Chapter V “The End-game”, Diagrams 78–81",
    "revision": 1,
    "estMinutes": 7,
    "notationNote": "This 1915 translation uses descriptive notation. Files are named after the piece that starts on them and each side counts ranks from its own back rank, so R-B2 is Rc2 or Rf2 for White and Rc7 or Rf7 for Black. Kt is the knight, x is a capture, ch is check.",
    "steps": [
        # The sentence that only points to Diagram 78 is printed around the board in the e-text
        # and is left out; the excerpt stops before it and starts again after it.
        # Shown, not asked, and without the words that lead into it ("Although White has one pawn
        # more, he can only win by reducing the mobility of the Black Rook through the following
        # manœuvre:"). 1. R-B2 is Stockfish's first choice, but it is not the only win: a search
        # of 20 million nodes gives 1. P-R7 and 1. K-B3 as winning too, so "can only win by" is
        # not quoted and the learner is not asked to find the one move.
        {"type": "board", "fen": d78, "diagram": 78, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("End-games with Rook against Rook are the most frequent", end="greater mobility of the Rook."),
            s.para(D78, begin="1. R-B2, R-Q2; 2. R-R2, R-R2.", end="effects its capture."),
        ]},
        {"type": "board", "fen": after(d78, tied), "diagram": 78, "diagramFen": d78, "afterDiagramMoves": tied, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(D78, begin="If, on the other hand, the Black King tries")]},
        # Left out: the next paragraph ("Having the move, Black would draw the game by: 1. ... R-Q7ch;
        # 2. K-R3, R-R7", the Rook behind the passed pawn). Stockfish does not hold that line for a
        # draw: after 2. ... R-R7 it gives 3. P-R7 with a winning advantage for White (about four
        # pawns at depth 31), whose Rook guards the pawn from the side and is not tied to it.
        {"type": "board", "fen": d79, "diagram": 79, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(D79, end="can mostly be obtained in this end-game.")]},
        {"type": "try", "fen": d79, "diagram": 79, "orientation": "black", "moves": ucis(d79, ["Rc7", "Rg2", "Rd7+"]),
         "before": [s.para(D79, begin="But here, too, Black forces a draw", end="with a pretty manœuvre:")],
         "after": [s.para(D79, begin="1. ... R-B2; 2. R-KKt2, R-Q2ch;")]},
        # The paragraph's opening sentence promises cases with the Queen too, which are not shown here.
        {"type": "board", "fen": d80, "diagram": 80, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(D80, end="give up the Rook for the pawn.")]},
        {"type": "board", "fen": d81, "diagram": 81, "orientation": "white"},
        {"type": "try", "fen": d81, "diagram": 81, "orientation": "black", "moves": ucis(d81, ["Rxd7", "Rxd7", "g3"]),
         "before": [s.para(D80, begin="Two passed pawns win,")],
         "after": [s.para("as Black gives up his Rook at Q7 and plays P-Kt6")]},
    ],
})
