from trainer_pipeline.lesson_builder import Source, from_start, ucis, write

s = Source("blue-book-of-chess-1910")
# The book has no name for the in-between move. It gives the idea as a maxim ("a move of importance
# which you can make before you take him") and, in the "Preliminary Game", shows a check that
# should have come before a recapture; the lesson is those two passages and nothing else.
pawn_taken = ["e4", "e5", "Bc4", "Bc5", "c3", "Nc6", "d4", "exd4"]
ROWS_4_5 = "4. Q's Pawn to Q's 4th."
NOTE_5 = "Here you have played without due consideration."

write({
    "id": "bluebook-move-before-taking",
    "conceptId": "tactics.intermezzo",
    "sourceId": s.meta["id"],
    "title": "A move to make before you take",
    "locator": "Chapter I, “Maxims and Advice for an Inexperienced Player” and “Preliminary Game”, the note to move 5",
    "revision": 1,
    "estMinutes": 3,
    "notationNote": "This book of 1910 writes its moves in words and names each square from the side of the player who moves: “Queen to K. R's 5th” is Qh5 for White. Kt. is the knight, (ch.) check.",
    "steps": [
        {"type": "text", "paragraphs": [s.para("When an exchange of two or more Pieces appears inevitable")]},
        # Of the two rows printed together only the first is quoted before the question: the second
        # is the recapture the game made, which the note calls a mistake.
        # Left out: the first two sentences of the note ("Black's third move ... afforded you an
        # opportunity of gaining a striking advantage, but omitting this, you have enabled him to
        # gain a valuable Pawn for nothing"). Stockfish agrees that the check is the move (about
        # +0.35, against -0.5 for the recapture) but not that the advantage is striking.
        {"type": "board", "fen": from_start(pawn_taken), "fromMoves": pawn_taken, "orientation": "white"},
        {"type": "try", "fen": from_start(pawn_taken), "fromMoves": pawn_taken, "orientation": "white",
         "moves": ucis(from_start(pawn_taken), ["Bxf7+", "Kxf7", "Qh5+", "Kf8", "Qxc5+"]),
         "before": [s.para(ROWS_4_5, end="4. Pawn takes Q's Pawn.")],
         "after": [
             s.para(NOTE_5, begin="Observe, now, your reply to his third move"),
             s.para("5. K's B. takes K. B. Pawn (ch.)"),
             s.para("In this variation, you see Black has lost"),
         ]},
    ],
})
