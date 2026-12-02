from trainer_pipeline.lesson_builder import Source, ucis, write

s = Source("lasker-chess-and-checkers-1918")
d58 = s.diagram(58, "w")
d60 = s.diagram(60, "b", "KQkq")
d61 = s.diagram(61, "w")
PAWNS = "The most difficult problem in the conduct of the middle-game"

write({
    "id": "lasker-pawn-weaknesses",
    "conceptId": "positional.pawn-structure",
    "sourceId": s.meta["id"],
    "title": "Pawn moves in the middle game: weak squares and the backward Pawn",
    "locator": "Part I, section “Special Terms” (Double, Passed, Isolated and Backward Pawn); Part III, section “The Middle Game”, Diagrams 58, 60 and 61",
    "revision": 1,
    "estMinutes": 9,
    "notationNote": "This 1918 text writes Kt for the knight and names the piece and its target square: Kt-d5 is today's Nd5, P-e4 is e4.",
    "steps": [
        {"type": "text", "paragraphs": [
            s.para("Two Pawns of the same player standing in one file"),
            s.para("A Pawn whose advance to the eighth rank is not blocked"),
            s.para("A Pawn is called isolated if there are no Pawns"),
            s.para("A Pawn is called backward if he cannot advance far enough"),
        ]},
        # Left out of this paragraph: one sentence that points back to Diagrams 48, 49, 50 and 52,
        # which are not part of this lesson.
        {"type": "text", "paragraphs": [
            s.para(PAWNS, end="cannot any longer be defended by a Pawn."),
            s.para(PAWNS, begin="It is less apparent why a Pawn move should create a weakness", end="invariably shows itself in the ending."),
        ]},
        {"type": "board", "fen": d58, "diagram": 58, "orientation": "white"},
        {"type": "try", "fen": d58, "diagram": 58, "orientation": "white",
         # Only the first move is asked: the recaptures that follow are forced.
         "moves": ucis(d58, ["Re8+"]),
         "before": [s.para(PAWNS, begin="In the position of Diagram 58 for instance, White", end="as soon as the Queen and the Rook are exchanged.")],
         "after": [s.para(PAWNS, begin="The following play may ensue:")]},
        {"type": "text", "paragraphs": [
            s.para("For the time being Black has the opposition so that White's King"),
            s.para("This example brings out another reason why it is advantageous"),
        ]},
        {"type": "board", "fen": d60, "diagram": 60, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("A disadvantage due to Pawn moves which up to now has not yet been")]},
        {"type": "board", "fen": d61, "diagram": 61, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("Diagram 61 shows a position which occurred in one of the match")]},
    ],
})
